import { shopOrder, shopRefund } from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import {
  GALLERY_PAYMENT_METHOD_LABELS,
  type GalleryPaymentMethod,
  checkGalleryPayment,
} from "@auction/shop-domain";
import { eq } from "drizzle-orm";
import type { ShopTransactionEffects } from "../../../application/ports/shop-unit-of-work.js";
import { ShopApiError } from "../../../errors/shop-api-error.js";
import { shopPhaseDbSession } from "../../drizzle-shop-transaction-effects.js";
import { reconcileRefundAdjustments } from "../../refund-adjustments.js";
import {
  applyFramingEffectsForRefund,
  recomputeOrderRefundStatus,
} from "../../refund-settlement.js";

/**
 * Records a refund as paid to the customer outside LAX's payment provider: the order's refunded
 * total and the artist's payout are settled exactly as when Stripe confirms a refund, and
 * `shop.refund.completed` is raised. Used by "mark settled outside" for a refund that failed for
 * good, and for every refund of a gallery sale, which was never paid through Stripe.
 */
export async function settleRefundOutsideLax(
  tx: ShopTransactionEffects,
  input: {
    refundId: string;
    orderId: string;
    orderTotalPence: number;
    reference: string;
    reason: string;
    actorSubjectId: string;
    now: Date;
  },
): Promise<void> {
  const db = shopPhaseDbSession(tx);
  await db
    .update(shopRefund)
    .set({
      status: "succeeded",
      lastError: null,
      settledOutsideAt: input.now,
      settledOutsideReference: input.reference,
      settledOutsideReason: input.reason,
      settledOutsideBySubjectId: input.actorSubjectId,
      updatedAt: input.now,
    })
    .where(eq(shopRefund.id, input.refundId));
  const { succeededTotal } = await recomputeOrderRefundStatus(
    db,
    input.orderId,
    input.orderTotalPence,
  );
  await applyFramingEffectsForRefund(db, input.orderId, input.orderTotalPence, succeededTotal);
  await reconcileRefundAdjustments(db, input.refundId);
  await tx.events.append({
    aggregateType: "shop_refund",
    aggregateId: input.refundId,
    eventType: "shop.refund.completed",
    payload: {
      schemaVersion: 1,
      refundId: input.refundId,
      orderId: input.orderId,
      status: "succeeded",
    },
  });
}

/** How the gallery gave a gallery sale's buyer their money back, as staff record it. */
export type GalleryRefundInput = {
  method: GalleryPaymentMethod | string;
  /** The terminal refund receipt or the transfer reference; none for cash. */
  reference?: string | null;
};

export type GalleryRefundSettlement = { reference: string; reason: string } | null;

function invalid(message: string): never {
  throw new ShopApiError(SHOP_API_ERROR_CODES.VALIDATION, message, 400);
}

/**
 * A gallery sale was paid at the gallery (card terminal, bank transfer or cash), never through
 * Stripe, so its refunds are paid there too: they are recorded as settled outside LAX at once, with
 * how they were paid and the reference finance matches, and never sent to Stripe (where they could
 * only fail for want of a payment intent). Returns null for an online order, which refunds through
 * Stripe as before. The rules are the gallery payment's own (shop-domain `checkGalleryPayment`).
 */
export async function galleryRefundSettlement(
  tx: ShopTransactionEffects,
  orderId: string,
  input: GalleryRefundInput | undefined,
): Promise<GalleryRefundSettlement> {
  const [order] = await shopPhaseDbSession(tx)
    .select({ salesChannel: shopOrder.salesChannel })
    .from(shopOrder)
    .where(eq(shopOrder.id, orderId))
    .limit(1);
  if (order?.salesChannel !== "gallery") {
    if (input) invalid("Only a gallery sale is refunded in the gallery");
    return null;
  }
  if (!input) invalid("Say how the gallery refunded the buyer");
  const checked = checkGalleryPayment({
    paymentMethod: input.method,
    paymentReference: input.reference ?? null,
  });
  if (!checked.ok) {
    const problem = checked.problems[0];
    if (problem?.field === "paymentMethod") invalid("Say how the gallery refunded the buyer");
    if (problem?.code === "too_long") invalid("The refund reference is too long");
    invalid("Enter the refund's terminal receipt number or transfer reference");
  }
  const method = GALLERY_PAYMENT_METHOD_LABELS[checked.paymentMethod];
  return {
    reference: checked.paymentReference ?? method,
    reason: `Refunded in the gallery: ${method.toLowerCase()}`,
  };
}
