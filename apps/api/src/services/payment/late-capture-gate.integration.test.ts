import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { bidIdentityDirectory, legalEntity, lot, payment } from "@auction/db/schema";
import { CapturingLatePaymentRecorder } from "@auction/finance-runtime";
import { DrizzlePaymentRepository } from "@auction/persistence/repositories";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mockDomainEventSink } from "../../test/domain-event-sink-mock.js";
import { transactionRunnerFromDb } from "../../test/transaction-runner-from-db.js";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { LateCaptureGate } from "./late-capture-gate.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * Late money found by the stale-payment expiry, against the real tables: a blocked invoice is
 * kept in manual review and never captured; a clear one is captured as before. Stripe is not
 * involved; the capture itself is a spy.
 */
describe.skipIf(!HAS_DB)("late payment capture gate (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const payments = new DrizzlePaymentRepository(db);
  const run = randomUUID().slice(0, 8);
  const winnerId = `lcg-winner-${run}`;
  const payerId = `lcg-payer-${run}`;
  const buyerEntity = randomUUID();
  const sellerEntity = randomUUID();
  const lotIds = [randomUUID(), randomUUID()];
  const paymentIds: string[] = [];

  beforeAll(async () => {
    const now = new Date();
    await seedIdentityUserFixtures(
      db,
      [winnerId, payerId].map((id) => ({ id, name: id, email: `${id}@integration.test` })),
    );
    await db.insert(bidIdentityDirectory).values(
      [winnerId, payerId].map((id) => ({
        subjectId: id,
        name: id,
        email: `${id}@integration.test`,
        identityCreatedAt: now,
      })),
    );
    await db.insert(legalEntity).values(
      [buyerEntity, sellerEntity].map((id) => ({
        id,
        displayName: `Entity ${id.slice(0, 6)}`,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: winnerId,
        status: "approved" as const,
      })),
    );
    await db.insert(lot).values(
      lotIds.map((id, i) => ({
        id,
        title: `Late ${run} ${i}`,
        images: [],
        auctionType: "english" as const,
        startingPrice: "10.00",
        currentPrice: "100.00",
        minBidIncrement: "10.00",
        startTime: new Date(now.getTime() - 3 * 86_400_000),
        endTime: new Date(now.getTime() - 86_400_000),
        status: "ended" as const,
        sellerLegalEntityId: sellerEntity,
        winnerId,
        buyerLegalEntityId: buyerEntity,
      })),
    );
    const rows = await db
      .insert(payment)
      .values(
        lotIds.map((lotId) => ({
          lotId,
          buyerId: winnerId,
          paidByUserId: payerId,
          buyerLegalEntityId: buyerEntity,
          sellerLegalEntityId: sellerEntity,
          amount: "100.00",
          platformFee: "10.00",
          status: "pending" as const,
        })),
      )
      .returning({ id: payment.id });
    paymentIds.push(...rows.map((r) => r.id));
  });

  afterAll(async () => {
    for (const id of paymentIds) await db.delete(payment).where(eq(payment.id, id));
    for (const id of lotIds) await db.delete(lot).where(eq(lot.id, id));
    await db.delete(legalEntity).where(eq(legalEntity.id, buyerEntity));
    await db.delete(legalEntity).where(eq(legalEntity.id, sellerEntity));
    for (const id of [winnerId, payerId]) {
      await db.delete(bidIdentityDirectory).where(eq(bidIdentityDirectory.subjectId, id));
    }
    await deleteIdentityUserFixtures(db, [winnerId, payerId]);
    await closeDb(db);
  });

  function recorderWith(captureBlock: unknown) {
    const capture = vi.fn().mockResolvedValue({ captured: true });
    const gate = new LateCaptureGate(
      payments,
      { captureBlock: vi.fn().mockResolvedValue(captureBlock) } as never,
      mockDomainEventSink() as never,
    );
    const recorder = new CapturingLatePaymentRecorder(
      { capture },
      { record: vi.fn() },
      transactionRunnerFromDb(db),
      gate,
    );
    return { recorder, capture };
  }

  const paid = (paymentId: string) => ({
    paymentId,
    amountPence: 10_000,
    buyerLegalEntityId: buyerEntity,
    state: {
      kind: "paid" as const,
      paymentIntentId: `pi_${run}_${paymentId.slice(0, 4)}`,
      chargeId: `ch_${run}_${paymentId.slice(0, 4)}`,
      amountReceivedPence: 10_000,
    },
  });

  it("keeps late money for a held winner in manual review and does not capture it", async () => {
    const id = paymentIds[0] as string;
    const { recorder, capture } = recorderWith({ kind: "held", reason: "aml_hold" });
    await recorder.recordPaid(paid(id));
    expect(capture).not.toHaveBeenCalled();
    const [row] = await db.select().from(payment).where(eq(payment.id, id));
    expect(row?.status).toBe("requires_manual_review");
    expect(row?.stripePaymentIntentId).toBe(`pi_${run}_${id.slice(0, 4)}`);
  });

  it("captures late money when nothing blocks it (control)", async () => {
    const id = paymentIds[1] as string;
    const { recorder, capture } = recorderWith(null);
    await recorder.recordPaid(paid(id));
    expect(capture).toHaveBeenCalledTimes(1);
    const [row] = await db.select().from(payment).where(eq(payment.id, id));
    expect(row?.status).toBe("pending");
  });
});
