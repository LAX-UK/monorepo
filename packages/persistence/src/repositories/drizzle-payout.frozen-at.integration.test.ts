import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, payout, user } from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * The moment a payout stops taking lines is stored once, by every way a status is written, so the
 * books can date its bill by it.
 */
describe.skipIf(!HAS_DB)("a payout's freeze moment (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePayoutRepository(db);
  const userId = `payout-frozen-${randomUUID()}`;
  const entityIds: string[] = [];

  beforeAll(async () => {
    const now = new Date();
    await db.insert(user).values({
      id: userId,
      name: "Payout Frozen",
      email: `${userId}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await db.delete(payout).where(inArray(payout.legalEntityId, entityIds));
    await db.delete(legalEntity).where(inArray(legalEntity.id, entityIds));
    await db.delete(user).where(eq(user.id, userId));
  });

  /** A payout for a seller of its own: a seller has one open payout. */
  async function created() {
    const entityId = randomUUID();
    entityIds.push(entityId);
    const now = new Date();
    await db.insert(legalEntity).values({
      id: entityId,
      displayName: "Payout Frozen Entity",
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: userId,
      status: "approved",
      createdAt: now,
      updatedAt: now,
    });
    return repo.create({
      legalEntityId: entityId,
      periodStart: new Date(Date.now() - 1_000),
      periodEnd: new Date(),
      grossAmount: "100.00",
      platformFee: "5.00",
      stripeFee: "0.00",
      netAmount: "95.00",
      currency: "GBP",
    });
  }

  const stored = async (payoutId: string) => {
    const [row] = await db.select().from(payout).where(eq(payout.id, payoutId));
    if (!row) throw new Error("payout missing");
    return row;
  };

  it("makes a new payout dated by its freeze day, with the first bill version and no freeze yet", async () => {
    const row = await stored((await created()).id);
    expect(row).toMatchObject({ billAtCreation: false, billVersion: 1, frozenAt: null });
  });

  it("stamps the moment the payout leaves scheduled, whichever write moves it", async () => {
    const byStatus = await created();
    const byConditional = await created();
    const byReconcile = await created();
    await repo.updateStatus(byStatus.id, { status: "in_transit" });
    await repo.updateStatusIfCurrent(byConditional.id, "scheduled", { status: "failed" });
    await repo.reconcileStripeTransfer(byReconcile.id, {
      status: "in_transit",
      stripeTransferId: `tr_${randomUUID().replace(/-/g, "")}`,
    });
    for (const { id } of [byStatus, byConditional, byReconcile]) {
      expect((await stored(id)).frozenAt).toBeInstanceOf(Date);
    }
  });

  it("keeps the first moment when the payout moves between later statuses", async () => {
    const payoutRow = await created();
    await repo.updateStatus(payoutRow.id, { status: "failed" });
    const first = (await stored(payoutRow.id)).frozenAt;
    await new Promise((resolve) => setTimeout(resolve, 20));
    await repo.updateStatus(payoutRow.id, { status: "in_transit" });
    await repo.updateStatus(payoutRow.id, { status: "paid", processedAt: new Date() });
    expect((await stored(payoutRow.id)).frozenAt).toEqual(first);
  });

  it("stamps nothing on a conditional move that did not happen", async () => {
    const payoutRow = await created();
    expect(
      await repo.updateStatusIfCurrent(payoutRow.id, "in_transit", { status: "paid" }),
    ).toBeNull();
    expect((await stored(payoutRow.id)).frozenAt).toBeNull();
  });

  it("clears the moment when the payout is open again, and the database refuses an open payout with one", async () => {
    const payoutRow = await created();
    await repo.updateStatus(payoutRow.id, { status: "in_transit" });
    await repo.updateStatus(payoutRow.id, { status: "scheduled" });
    expect((await stored(payoutRow.id)).frozenAt).toBeNull();
    await expect(
      db.update(payout).set({ frozenAt: new Date() }).where(eq(payout.id, payoutRow.id)),
    ).rejects.toThrow();
  });
});
