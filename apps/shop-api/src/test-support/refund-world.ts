import type { Database } from "@auction/db";
import {
  shopFulfilment,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { payoutHasRefundToReview } from "../infrastructure/payout-refund-guard.js";
import {
  completeFixtureOrderPayment,
  createPendingPaymentOrderWithReservedEdition,
  grantLaxSaleAuthority,
  importTestArtwork,
  insertTestOwnerParty,
  integrationSuffix,
  requireDefined,
} from "./shop-fixtures.js";

export const ITEM_PENCE = 8_000;
export const DELIVERY_PENCE = 1_200;

export type RefundWorld = Awaited<ReturnType<typeof createRefundWorld>>;

/**
 * A paid order with one artist item of £80.00 and a £12.00 delivery charge, and the artist's payout
 * for the item, due and not blocked: only the guards can hold it.
 */
export async function createRefundWorld(
  db: Database,
  label: string,
  options: {
    payoutStatus?: "due" | "pending_refund_period" | "paid";
    deductionsPence?: number;
    /** False leaves the item with no artist payout yet; `addPayout` writes it. */
    withPayout?: boolean;
    /** What holds the payout from the start; null (the default) is a payout nothing holds. */
    blockedReason?: "pending_possession" | "cancellation" | null;
    /** When the payout falls due; the default is long past, so only the guards can hold it. */
    payoutDueAt?: Date;
  } = {},
) {
  const suffix = integrationSuffix(label);
  const imported = await importTestArtwork(db, label);
  await grantLaxSaleAuthority(db, imported.artworkId, 1);
  const pending = await createPendingPaymentOrderWithReservedEdition(db, {
    artworkId: imported.artworkId,
    suffix,
    totalPence: ITEM_PENCE,
  });
  await completeFixtureOrderPayment(db, pending, `evt-pay-${suffix}`);
  const paymentIntentId = `pi_${suffix}`;
  await db
    .update(shopOrder)
    .set({
      stripePaymentIntentId: paymentIntentId,
      fulfilmentSurchargePence: DELIVERY_PENCE,
      totalPence: ITEM_PENCE + DELIVERY_PENCE,
    })
    .where(eq(shopOrder.id, pending.orderId));
  const [line] = await db
    .select({ id: shopOrderLine.id })
    .from(shopOrderLine)
    .where(eq(shopOrderLine.orderId, pending.orderId))
    .limit(1);
  const lineId = requireDefined(line?.id, "order line");
  const ownerPartyId = await insertTestOwnerParty(db, { identitySubjectId: `payee-${suffix}` });
  const deductions = options.deductionsPence ?? 0;
  /** Writes the artist's payout for the item; its id is `payoutId` from then on. */
  const addPayout = async () => {
    const [payout] = await db
      .insert(shopPayoutLedger)
      .values({
        orderLineId: lineId,
        ownerPartyId,
        grossPence: ITEM_PENCE,
        deductionsPence: deductions,
        netPence: ITEM_PENCE - deductions,
        payoutDueAt: options.payoutDueAt ?? new Date("2000-01-01T00:00:00Z"),
        status: options.payoutStatus ?? "due",
        source: "order_line",
        blockedReason: options.blockedReason ?? null,
        ...(options.payoutStatus === "paid"
          ? { paidAt: new Date(), paidReference: "ref", paidBySubjectId: "staff" }
          : {}),
      })
      .returning({ id: shopPayoutLedger.id });
    payoutId = requireDefined(payout?.id, "payout");
    return payoutId;
  };
  let payoutId = "";
  if (options.withPayout !== false) await addPayout();

  let eventCounter = 0;
  return {
    db,
    suffix,
    orderId: pending.orderId,
    lineId,
    get payoutId() {
      return payoutId;
    },
    addPayout,
    ownerPartyId,
    paymentIntentId,
    nextEventId: () => `evt-${suffix}-${++eventCounter}`,
    async payout() {
      const [row] = await db
        .select()
        .from(shopPayoutLedger)
        .where(eq(shopPayoutLedger.id, payoutId));
      return requireDefined(row, "payout row");
    },
    adjustments: () =>
      db
        .select()
        .from(shopPayoutRefundAdjustment)
        .where(eq(shopPayoutRefundAdjustment.payoutId, payoutId))
        .orderBy(asc(shopPayoutRefundAdjustment.createdAt), asc(shopPayoutRefundAdjustment.id)),
    async adjustmentFor(refundId: string) {
      const [row] = await db
        .select()
        .from(shopPayoutRefundAdjustment)
        .where(eq(shopPayoutRefundAdjustment.refundId, refundId));
      return row;
    },
    /** The order's fulfilment, as the payment made it: not yet handed over. */
    async fulfilmentId() {
      const [row] = await db
        .select({ id: shopFulfilment.id })
        .from(shopFulfilment)
        .where(eq(shopFulfilment.orderId, pending.orderId));
      return requireDefined(row?.id, "fulfilment");
    },
    /** The item is handed over: the fulfilment has its possession date, as the staff step writes it. */
    async recordPossession() {
      await db
        .update(shopFulfilment)
        .set({ status: "collected", possessionAt: new Date() })
        .where(eq(shopFulfilment.orderId, pending.orderId));
    },
    /** What a cancellation after possession records on the sale: its refund, from the cancellation. */
    async recordCancellation() {
      const [row] = await db
        .insert(shopRefund)
        .values({
          orderId: pending.orderId,
          orderLineId: lineId,
          amountPence: ITEM_PENCE,
          idempotencyKey: `cancellation:${suffix}`,
          requestedBySubjectId: "staff",
          source: "cancellation",
          purpose: "item",
          stripeRefundId: `re_cancel_${suffix}`,
          submittedAt: new Date(),
        })
        .returning({ id: shopRefund.id });
      return requireDefined(row?.id, "cancellation refund");
    },
    async refund(refundId: string) {
      const [row] = await db.select().from(shopRefund).where(eq(shopRefund.id, refundId));
      return requireDefined(row, "refund row");
    },
    /** Whether the refund guard holds the payout. */
    async heldForRefund() {
      const held = await db
        .select({ id: shopPayoutLedger.id })
        .from(shopPayoutLedger)
        .where(and(eq(shopPayoutLedger.id, payoutId), payoutHasRefundToReview(db)));
      return held.length === 1;
    },
  };
}
