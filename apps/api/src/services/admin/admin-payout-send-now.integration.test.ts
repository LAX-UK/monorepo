import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { legalEntity, lot, payment, payout, payoutLine } from "@auction/db/schema";
import { ConnectTransferInitiationService } from "@auction/finance-runtime";
import {
  DrizzlePayoutRepository,
  DrizzleTransactionRunner,
} from "@auction/persistence/repositories";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  deleteIdentityUserFixtures,
  seedIdentityUserFixtures,
} from "../../testing/identity-user-fixtures.js";
import { InMemoryIdempotencyStore } from "../../testing/staff-mutation-guards.js";
import { AdminPayoutSendNowService } from "./admin-payout-send-now.service.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

type FakeTransfer = {
  id: string;
  transfer_group: string;
  destination: string;
  amount: number;
  currency: string;
  metadata: Record<string, string>;
};

/**
 * Two people pressing Send now on the same payout at the same moment: the payout row lock inside
 * the transfer step lets exactly one Stripe transfer be created, whatever the claim in front of it
 * does. The Stripe client is an in-memory fake that never leaves the process.
 */
describe.skipIf(!HAS_DB)("Send now pressed twice at once (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const repo = new DrizzlePayoutRepository(db);
  const runner = new DrizzleTransactionRunner(db);
  const run = randomUUID().slice(0, 8);
  const userId = `send-now-${run}`;
  const buyerId = randomUUID();
  const sellerId = randomUUID();
  const lotId = randomUUID();
  const created: FakeTransfer[] = [];
  let payoutId: string;

  const stripe = {
    charges: { retrieve: async () => ({ currency: "gbp" }) },
    transfers: {
      list: async (params: { transfer_group?: string }) => ({
        data: created.filter((t) => t.transfer_group === params.transfer_group),
        has_more: false,
      }),
      create: async (params: Omit<FakeTransfer, "id">) => {
        // A slow Stripe: the second press has time to reach the lock while the first is inside it.
        await new Promise((resolve) => setTimeout(resolve, 50));
        const transfer = { ...params, id: `tr_fake_${created.length + 1}` };
        created.push(transfer);
        return transfer;
      },
    },
  };

  const transfers = new ConnectTransferInitiationService(
    { warn: () => {}, error: () => {}, info: () => {} } as never,
    {
      findLegalEntityById: async () => ({ stripeConnectAccountId: "acct_fake4821" }),
      findStripeChargeIdByPaymentId: async () => `ch_fake_${run}`,
    } as never,
    { get: () => stripe } as never,
    { syncAccountFromStripe: async () => ({ ready: true }) } as never,
    repo,
    { publish: async () => {} } as never,
    undefined,
    { runner, events: { withTx: () => ({ publish: async () => {} }) } },
  );

  const readyEntity = {
    stripeConnectAccountId: "acct_fake4821",
    stripeConnectPayoutsEnabled: true,
    stripeConnectRequirementsCurrentlyDue: [],
    stripeConnectRequirementsErrors: [],
    stripeConnectDisabledReason: null,
  };

  function serviceWith(claims: InMemoryIdempotencyStore) {
    return new AdminPayoutSendNowService(
      repo,
      { findById: async () => readyEntity } as never,
      transfers,
      { publish: vi.fn().mockResolvedValue(undefined), withTx: vi.fn() },
      claims,
      { findById: async (id: string) => ({ id, name: `Staff ${id}` }) } as never,
    );
  }

  beforeAll(async () => {
    const now = new Date();
    await seedIdentityUserFixtures(db, [
      { id: userId, name: "Send Now", email: `${userId}@integration.test` },
    ]);
    await db.insert(legalEntity).values(
      [buyerId, sellerId].map((id, i) => ({
        id,
        displayName: `Send Now ${i}`,
        kind: "individual" as const,
        subkind: "private_collector" as const,
        createdByUserId: userId,
        status: "approved" as const,
      })),
    );
    await db.insert(lot).values({
      id: lotId,
      title: "Send now",
      images: [],
      auctionType: "english",
      startingPrice: "10.00",
      currentPrice: "100.00",
      minBidIncrement: "10.00",
      startTime: new Date(now.getTime() - 3 * 86_400_000),
      endTime: new Date(now.getTime() - 86_400_000),
      status: "ended",
      sellerLegalEntityId: sellerId,
      winnerId: userId,
      buyerLegalEntityId: buyerId,
    });
    const [paid] = await db
      .insert(payment)
      .values({
        lotId,
        buyerId: userId,
        buyerLegalEntityId: buyerId,
        sellerLegalEntityId: sellerId,
        amount: "100.00",
        platformFee: "5.00",
        status: "captured",
        stripeChargeId: `ch_fake_${run}`,
      })
      .returning({ id: payment.id });
    const made = await repo.create({
      legalEntityId: sellerId,
      periodStart: new Date(0),
      periodEnd: now,
      grossAmount: "100.00",
      platformFee: "5.00",
      stripeFee: "0.00",
      netAmount: "95.00",
      currency: "GBP",
    });
    payoutId = made.id;
    await db.insert(payoutLine).values({
      payoutId,
      paymentId: paid?.id as string,
      amount: "95.00",
      kind: "sale",
    });
  });

  afterAll(async () => {
    await db.delete(payoutLine).where(eq(payoutLine.payoutId, payoutId));
    await db.delete(payout).where(eq(payout.id, payoutId));
    await db.delete(payment).where(eq(payment.lotId, lotId));
    await db.delete(lot).where(eq(lot.id, lotId));
    await db.delete(legalEntity).where(inArray(legalEntity.id, [buyerId, sellerId]));
    await deleteIdentityUserFixtures(db, [userId]);
  });

  it("creates exactly one Stripe transfer even when each press has its own claim", async () => {
    // Separate claim stores: nothing in front of the payout row lock tells the two presses apart.
    const first = serviceWith(new InMemoryIdempotencyStore());
    const second = serviceWith(new InMemoryIdempotencyStore());

    const [a, b] = await Promise.all([
      first.send("staff-a", payoutId, { expectedNetAmount: "95.00" }),
      second.send("staff-b", payoutId, { expectedNetAmount: "95.00" }),
    ]);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      amount: 9_500,
      currency: "gbp",
      destination: "acct_fake4821",
      transfer_group: `payout:${payoutId}`,
    });
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const refused = [a, b].find((outcome) => !outcome.ok);
    expect(refused).toMatchObject({ ok: false });
    expect(["payout_state_changed", "not_scheduled"]).toContain(
      (refused as { reason: string }).reason,
    );
    const [after] = await db.select().from(payout).where(eq(payout.id, payoutId));
    expect(after).toMatchObject({ status: "in_transit", stripeTransferId: created[0]?.id });
  });

  it("refuses a later press on the paid payout and creates nothing more", async () => {
    const late = serviceWith(new InMemoryIdempotencyStore());

    const outcome = await late.send("staff-c", payoutId, { expectedNetAmount: "95.00" });

    expect(outcome).toMatchObject({ ok: false, reason: "not_scheduled" });
    expect(created).toHaveLength(1);
  });
});
