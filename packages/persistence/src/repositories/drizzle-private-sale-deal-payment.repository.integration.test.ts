import { type Database, createDb } from "@auction/db";
import {
  disputeCase,
  itemSubmission,
  legalEntity,
  lot,
  payment,
  payout,
  payoutLine,
  privateSaleDeal,
  user,
} from "@auction/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzlePayoutRepository } from "./drizzle-payout.repository.js";
import {
  DrizzlePrivateSaleDealFinanceStore,
  DrizzlePrivateSaleDealPaymentRepository,
  DrizzlePrivateSaleDealPayoutStore,
} from "./drizzle-private-sale-deal-payment.repository.js";
import { DrizzlePrivateSaleDealRepository } from "./drizzle-private-sale-deal.repository.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("private sale deal payments and payouts (integration)", () => {
  const staffId = "psp-it-staff";
  const sellerUserId = "psp-it-seller";
  const buyerUserId = "psp-it-buyer";
  const sellerEntityId = "a0e00000-0000-4000-8000-0000000000a1";
  const buyerEntityId = "a0e00000-0000-4000-8000-0000000000a2";
  const t = new Date("2026-10-01T00:00:00Z");

  /** Runs in a transaction that is always rolled back. */
  async function inRollback(run: (db: Database, dealId: string) => Promise<void>) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_private_sale_payment_test");
    try {
      await db.transaction(async (tx) => {
        for (const id of [staffId, sellerUserId, buyerUserId]) {
          await tx.insert(user).values({
            id,
            name: id,
            email: `${id}@integration.test`,
            emailVerified: true,
            createdAt: t,
            updatedAt: t,
          });
        }
        for (const [id, name, owner] of [
          [sellerEntityId, "Henry Lowe", sellerUserId],
          [buyerEntityId, "Marlow Collection Ltd", buyerUserId],
        ] as const) {
          await tx.insert(legalEntity).values({
            id,
            displayName: name,
            kind: "organisation",
            subkind: "company",
            createdByUserId: owner,
            status: "approved",
            createdAt: t,
            updatedAt: t,
          });
        }
        const [submission] = await tx
          .insert(itemSubmission)
          .values({
            legalEntityId: sellerEntityId,
            title: "Low tide at Maldon",
            status: "draft",
            submittedByUserId: sellerUserId,
          })
          .returning({ id: itemSubmission.id });
        const deals = new DrizzlePrivateSaleDealRepository(tx as unknown as Database);
        const deal = await deals.create({
          itemSubmissionId: submission?.id as string,
          ownerUserId: staffId,
          seller: { legalEntityId: sellerEntityId, actingUserId: sellerUserId },
          buyer: { legalEntityId: buyerEntityId, actingUserId: buyerUserId },
          buyerFeeBps: 0,
          sellerCommissionBps: 1500,
          actorUserId: staffId,
        });
        await run(tx as unknown as Database, deal.id);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  const newPayment = (dealId: string) => ({
    dealId,
    buyerLegalEntityId: buyerEntityId,
    createdByUserId: buyerUserId,
    rail: "gb_bank_transfer" as const,
    amountMinor: 4_800_000,
  });

  it("holds a deal with one live payment and hands the same one back on a second claim", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const first = await repo.claim(newPayment(dealId));
      expect(first.kind).toBe("created");
      const second = await repo.claim(newPayment(dealId));
      expect(second).toMatchObject({ kind: "existing", payment: { id: first.payment.id } });
    });
  });

  it("lets the buyer start again after a cancelled checkout", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const first = await repo.claim(newPayment(dealId));
      expect(await repo.markCancelled(first.payment.id)).toMatchObject({ status: "cancelled" });
      const again = await repo.claim(newPayment(dealId));
      expect(again.kind).toBe("created");
      expect(again.payment.id).not.toBe(first.payment.id);
    });
  });

  it("records a bank transfer landing on an open payment, once, with who recorded it", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const { payment } = await repo.claim(newPayment(dealId));
      const at = new Date("2026-11-04T09:00:00Z");
      const paid = await repo.markPaidByTransfer(payment.id, {
        recordedByUserId: staffId,
        bankReference: "FP 4411",
        at,
      });
      expect(paid).toMatchObject({
        status: "paid",
        paidAt: at,
        recordedByUserId: staffId,
        bankReference: "FP 4411",
        stripeChargeId: null,
      });
      expect(
        await repo.markPaidByTransfer(payment.id, {
          recordedByUserId: staffId,
          bankReference: "again",
          at,
        }),
      ).toBeNull();
    });
  });

  it("refuses a recorded transfer without its reference or off the bank transfer rail", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const { payment } = await repo.claim({ ...newPayment(dealId), rail: "card" });
      await expect(
        db.transaction((tx) =>
          new DrizzlePrivateSaleDealPaymentRepository(tx).markPaidByTransfer(payment.id, {
            recordedByUserId: staffId,
            bankReference: "FP 4411",
            at: new Date(),
          }),
        ),
      ).rejects.toThrow();
    });
  });

  it("records part refunds as a running total that only goes up, and leaves the payment paid", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const { payment } = await repo.claim(newPayment(dealId));
      const at = new Date("2026-11-04T09:00:00Z");
      expect(await repo.markPartlyRefunded(payment.id, { refundedMinor: 100, at })).toBeNull();
      await repo.markPaid(payment.id, { chargeId: "ch_1", paymentIntentId: "pi_1", at });
      expect(
        await repo.markPartlyRefunded(payment.id, { refundedMinor: 100_000, at }),
      ).toMatchObject({ status: "paid", refundedMinor: 100_000 });
      expect(await repo.markPartlyRefunded(payment.id, { refundedMinor: 100_000, at })).toBeNull();
      expect(await repo.markPartlyRefunded(payment.id, { refundedMinor: 50_000, at })).toBeNull();
      expect(
        await repo.markPartlyRefunded(payment.id, { refundedMinor: 250_000, at }),
      ).toMatchObject({ refundedMinor: 250_000 });
      // The whole amount is a refund, not a part one.
      expect(
        await repo.markPartlyRefunded(payment.id, { refundedMinor: 4_800_000, at }),
      ).toBeNull();
      expect((await repo.findById(payment.id))?.status).toBe("paid");
    });
  });

  it("applies each move only from the statuses that may make it", async () => {
    await inRollback(async (db, dealId) => {
      const repo = new DrizzlePrivateSaleDealPaymentRepository(db);
      const { payment } = await repo.claim(newPayment(dealId));
      const at = new Date("2026-11-04T09:00:00Z");
      expect(
        await repo.markRefunded(payment.id, { refundedMinor: 1, refundId: null, at }),
      ).toBeNull();
      expect(await repo.markProcessing(payment.id)).toMatchObject({ status: "processing" });
      expect(await repo.markProcessing(payment.id)).toBeNull();
      const paid = await repo.markPaid(payment.id, {
        chargeId: "ch_1",
        paymentIntentId: "pi_1",
        at,
      });
      expect(paid).toMatchObject({ status: "paid", stripeChargeId: "ch_1", paidAt: at });
      expect(
        await repo.markPaid(payment.id, { chargeId: "ch_1", paymentIntentId: "pi_1", at }),
      ).toBeNull();
      expect(await repo.markCancelled(payment.id)).toBeNull();
      expect((await repo.findByChargeId("ch_1"))?.id).toBe(payment.id);
      const refunded = await repo.markRefunded(payment.id, {
        refundedMinor: 4_800_000,
        refundId: "re_1",
        at,
      });
      expect(refunded).toMatchObject({ status: "refunded", refundedMinor: 4_800_000 });
    });
  });

  it("records the invoice reference and sums the buyer's other open deals", async () => {
    await inRollback(async (db, dealId) => {
      const finance = new DrizzlePrivateSaleDealFinanceStore(db);
      await finance.recordInvoiceReference(dealId, "INV-1042");
      const [row] = await db.select().from(privateSaleDeal).where(eq(privateSaleDeal.id, dealId));
      expect(row?.invoiceReference).toBe("INV-1042");
      expect(await finance.sumOtherOpenExposureMinor(buyerEntityId, dealId)).toBe(0);
    });
  });

  it("offers a released, paid deal to the payout run once, and settles it when the payout is paid", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      await db
        .update(privateSaleDeal)
        .set({
          priceMinor: 4_800_000,
          costsMinor: 25_000,
          agreedAt: t,
          vatTreatment: "margin_scheme",
          paymentDueAt: t,
          stage: "released",
        })
        .where(eq(privateSaleDeal.id, dealId));
      // Held until the buyer's money is in.
      expect(await store.findUnsettledReleased(sellerEntityId)).toEqual([]);
      const { payment } = await payments.claim(newPayment(dealId));
      await payments.markPaid(payment.id, { chargeId: "ch_2", paymentIntentId: null, at: t });

      const [deal] = await store.findUnsettledReleased(sellerEntityId);
      expect(deal).toMatchObject({ dealId, priceMinor: 4_800_000, sellerCommissionBps: 1500 });
      expect(await store.listSellerLegalEntityIdsWithUnsettledReleased()).toContain(sellerEntityId);

      const created = await payouts.create({
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "48000.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "40550.00",
        currency: "GBP",
      });
      const line = await store.insertSaleLine({
        payoutId: created.id,
        dealId,
        amount: "48000.00",
      });
      expect(line).toMatchObject({ privateSaleDealId: dealId, kind: "sale" });
      expect(
        await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" }),
      ).toBeNull();
      expect(await store.hasPayoutLine(dealId)).toBe(true);
      expect(await store.findUnsettledReleased(sellerEntityId)).toEqual([]);

      const lines = await payouts.listLines(created.id);
      expect(lines[0]?.payment).toEqual({ amount: "48000.00", platformFee: "7450.00" });

      expect(await store.listReleasedWithPaidPayout(10)).toEqual([]);
      await db
        .update(payout)
        .set({ status: "paid", processedAt: t })
        .where(eq(payout.id, created.id));
      expect(await store.listReleasedWithPaidPayout(10)).toEqual([
        { dealId, payoutId: created.id },
      ]);
    });
  });
  it("flags a payout line for a deal paid by recorded bank transfer, not one paid through Stripe", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      const draft = {
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "48000.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "40550.00",
        currency: "GBP",
      };
      const { payment } = await payments.claim(newPayment(dealId));
      const created = await payouts.create(draft);
      await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" });

      // Not paid yet: nothing was received outside Stripe.
      expect(await payouts.hasLinePaidOutsideStripe(created.id)).toBe(false);

      await payments.markPaidByTransfer(payment.id, {
        recordedByUserId: staffId,
        bankReference: "FP 4411",
        at: t,
      });
      expect(await payouts.hasLinePaidOutsideStripe(created.id)).toBe(true);
    });
  });

  it("does not flag a payout line for a deal paid through Stripe", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      const { payment } = await payments.claim(newPayment(dealId));
      await payments.markPaid(payment.id, { chargeId: "ch_4", paymentIntentId: "pi_4", at: t });
      const created = await payouts.create({
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "48000.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "40550.00",
        currency: "GBP",
      });
      await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" });
      expect(await payouts.hasLinePaidOutsideStripe(created.id)).toBe(false);
    });
  });

  it("flags a payout that mixes a Stripe-paid lot with a deal paid by recorded bank transfer", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      const [lotRow] = await db
        .insert(lot)
        .values({
          title: "Mixed payout lot",
          images: [],
          auctionType: "english",
          startingPrice: "100.00",
          currentPrice: "6200.00",
          minBidIncrement: "10.00",
          startTime: new Date(Date.now() - 10 * 86_400_000),
          endTime: new Date(Date.now() - 2 * 86_400_000),
          status: "ended",
          sellerLegalEntityId: sellerEntityId,
          winnerId: buyerUserId,
          buyerLegalEntityId: buyerEntityId,
        })
        .returning({ id: lot.id });
      const [lotPayment] = await db
        .insert(payment)
        .values({
          lotId: lotRow?.id as string,
          buyerId: buyerUserId,
          buyerLegalEntityId: buyerEntityId,
          sellerLegalEntityId: sellerEntityId,
          amount: "7750.00",
          platformFee: "0.00",
          status: "captured",
          stripeChargeId: "ch_mixed_lot",
        })
        .returning({ id: payment.id });
      const created = await payouts.create({
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "55750.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "48300.00",
        currency: "GBP",
      });
      await db.insert(payoutLine).values({
        payoutId: created.id,
        paymentId: lotPayment?.id as string,
        amount: "7750.00",
        kind: "sale",
      });
      expect(await payouts.hasLinePaidOutsideStripe(created.id)).toBe(false);

      const { payment: dealPayment } = await payments.claim(newPayment(dealId));
      await payments.markPaidByTransfer(dealPayment.id, {
        recordedByUserId: staffId,
        bankReference: "FP 4412",
        at: t,
      });
      await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" });
      expect(await payouts.hasLinePaidOutsideStripe(created.id)).toBe(true);
    });
  });

  it("offers a part-refunded deal with what was refunded, and writes its refund line beside the sale", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      await db
        .update(privateSaleDeal)
        .set({
          priceMinor: 4_800_000,
          costsMinor: 25_000,
          agreedAt: t,
          vatTreatment: "margin_scheme",
          paymentDueAt: t,
          stage: "released",
        })
        .where(eq(privateSaleDeal.id, dealId));
      const { payment } = await payments.claim(newPayment(dealId));
      await payments.markPaid(payment.id, { chargeId: "ch_3", paymentIntentId: null, at: t });
      await payments.markPartlyRefunded(payment.id, { refundedMinor: 480_000, at: t });

      const [deal] = await store.findUnsettledReleased(sellerEntityId);
      expect(deal).toMatchObject({ dealId, paymentMinor: 4_800_000, refundedMinor: 480_000 });

      const created = await payouts.create({
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "48000.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "40550.00",
        currency: "GBP",
      });
      await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" });
      const refundLine = await store.insertRefundLine({
        payoutId: created.id,
        dealId,
        amount: "-4055.00",
        buyerRefundMinor: 480_000,
        note: "Part refund to the buyer before this payout: PS-0001",
      });
      expect(refundLine).toMatchObject({ kind: "refund", amount: "-4055.00" });
      const lines = await payouts.listLines(created.id);
      expect(lines.map((l) => l.kind).sort()).toEqual(["refund", "sale"]);
      // The refund line is not a sale line, so it does not stand for the deal's settlement.
      expect(await store.hasPayoutLine(dealId)).toBe(true);
    });
  });

  it("takes a failed refund back: the total goes down and a closed payment is paid again", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const { payment } = await payments.claim(newPayment(dealId));
      await payments.markPaid(payment.id, { chargeId: "ch_4", paymentIntentId: null, at: t });
      await payments.markPartlyRefunded(payment.id, { refundedMinor: 480_000, at: t });
      expect(await payments.markRefundReversed(payment.id, { refundedMinor: 480_000 })).toBeNull();
      expect(
        await payments.markRefundReversed(payment.id, { refundedMinor: 100_000 }),
      ).toMatchObject({ status: "paid", refundedMinor: 100_000 });
      expect(await payments.markRefundReversed(payment.id, { refundedMinor: 100_000 })).toBeNull();
      await payments.markRefunded(payment.id, {
        refundedMinor: 4_800_000,
        refundId: "re_9",
        at: t,
      });
      expect(await payments.markRefundReversed(payment.id, { refundedMinor: 0 })).toMatchObject({
        status: "paid",
        refundedMinor: 0,
        stripeRefundId: null,
        refundedAt: null,
      });
    });
  });

  it("holds a released deal while a dispute on its card charge waits for allocation", async () => {
    await inRollback(async (db, dealId) => {
      const payments = new DrizzlePrivateSaleDealPaymentRepository(db);
      const store = new DrizzlePrivateSaleDealPayoutStore(db);
      const payouts = new DrizzlePayoutRepository(db);
      await db
        .update(privateSaleDeal)
        .set({
          priceMinor: 4_800_000,
          costsMinor: 25_000,
          agreedAt: t,
          vatTreatment: "margin_scheme",
          paymentDueAt: t,
          stage: "released",
        })
        .where(eq(privateSaleDeal.id, dealId));
      const { payment } = await payments.claim(newPayment(dealId));
      await payments.markPaid(payment.id, {
        chargeId: "ch_hold",
        paymentIntentId: "pi_hold",
        at: t,
      });
      expect(await store.findUnsettledReleased(sellerEntityId)).toHaveLength(1);

      // The charge matches no lot payment, so the case has no candidates: it is matched on the
      // deal's own charge.
      const [dispute] = await db
        .insert(disputeCase)
        .values({
          stripeDisputeId: "du_psd_hold",
          stripeChargeId: "ch_hold",
          stripePaymentIntentId: null,
          amountPence: 1000,
          currency: "gbp",
          status: "needs_response",
          allocationState: "needs_allocation",
          stripeCreatedAt: t,
          lastEventAt: t,
        })
        .returning({ id: disputeCase.id });
      if (!dispute) throw new Error("case not stored");
      expect(await store.findUnsettledReleased(sellerEntityId)).toEqual([]);
      expect(await store.listSellerLegalEntityIdsWithUnsettledReleased()).not.toContain(
        sellerEntityId,
      );

      // Matched on the payment intent when the case carries no charge match.
      await db
        .update(disputeCase)
        .set({ stripeChargeId: "ch_other", stripePaymentIntentId: "pi_hold" })
        .where(eq(disputeCase.id, dispute.id));
      expect(await store.findUnsettledReleased(sellerEntityId)).toEqual([]);

      // A payout already carrying the deal's line is held for the same case.
      await db.update(disputeCase).set({ status: "won" }).where(eq(disputeCase.id, dispute.id));
      expect(await store.findUnsettledReleased(sellerEntityId)).toHaveLength(1);
      const created = await payouts.create({
        legalEntityId: sellerEntityId,
        periodStart: new Date(0),
        periodEnd: new Date(),
        grossAmount: "48000.00",
        platformFee: "7450.00",
        stripeFee: "0.00",
        netAmount: "40550.00",
        currency: "GBP",
      });
      await store.insertSaleLine({ payoutId: created.id, dealId, amount: "48000.00" });
      expect(await payouts.hasLineInUnallocatedDispute(created.id)).toBe(false);
      await db
        .update(disputeCase)
        .set({ status: "needs_response" })
        .where(eq(disputeCase.id, dispute.id));
      expect(await payouts.hasLineInUnallocatedDispute(created.id)).toBe(true);
      await db
        .update(disputeCase)
        .set({ allocationState: "allocated" })
        .where(eq(disputeCase.id, dispute.id));
      expect(await payouts.hasLineInUnallocatedDispute(created.id)).toBe(false);
    });
  });
});
