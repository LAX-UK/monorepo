import type { Database } from "@auction/db";
import { shopOrder, shopProcessedPaymentEvent, shopRefund } from "@auction/db/schema";
import { and, eq, isNull, or } from "drizzle-orm";
import type { ShopNotificationPublisher } from "../../../application/ports/shop-notification.publisher.js";
import type { StripeMoneyWebhookOutcome } from "../../../application/ports/stripe-money-webhook.types.js";
import { ShopPaymentWebhookError } from "../../../errors/shop-payment-webhook.error.js";
import { reconcileRefundAdjustments } from "../../refund-adjustments.js";
import {
  applyFramingEffectsForRefund,
  recomputeOrderRefundStatus,
} from "../../refund-settlement.js";
import type { ShopDomainEventPublisherMode } from "../../shop-domain-event-publisher.js";
import { createShopDomainEventPublisher } from "../../shop-domain-event-publisher.js";

export type CompleteRefundWebhookInput = {
  eventId: string;
  stripeRefundId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "succeeded" | "failed" | "pending" | "cancelled";
  shopRefundId?: string;
  /** The send of the refund this event is about; absent means the first. */
  shopRefundGeneration?: number;
  source: "refund.created" | "refund.updated" | "refund.failed";
};

type RefundStatus = CompleteRefundWebhookInput["status"];

const REFUND_STATUS_RANK: Record<RefundStatus, number> = {
  pending: 0,
  cancelled: 1,
  failed: 2,
  succeeded: 3,
};

function mergeRefundStatus(current: RefundStatus, incoming: RefundStatus): RefundStatus {
  return REFUND_STATUS_RANK[incoming] >= REFUND_STATUS_RANK[current] ? incoming : current;
}

async function resolveShopOrderForPaymentIntent(
  db: Database,
  paymentIntentId: string,
): Promise<{
  orderId: string;
  reference: string;
  totalPence: number;
  identitySubjectId: string;
} | null> {
  const [order] = await db
    .select({
      id: shopOrder.id,
      reference: shopOrder.reference,
      totalPence: shopOrder.totalPence,
      identitySubjectId: shopOrder.identitySubjectId,
    })
    .from(shopOrder)
    .where(eq(shopOrder.stripePaymentIntentId, paymentIntentId))
    .limit(1);
  if (!order) return null;
  return {
    orderId: order.id,
    reference: order.reference,
    totalPence: order.totalPence,
    identitySubjectId: order.identitySubjectId,
  };
}

/** Applies Stripe refund webhook side effects for a shop-owned payment intent. */
export async function completeRefundFromWebhook(
  db: Database,
  input: CompleteRefundWebhookInput,
  domainEventMode: ShopDomainEventPublisherMode,
  options?: { notifications?: ShopNotificationPublisher },
): Promise<StripeMoneyWebhookOutcome> {
  const order = await resolveShopOrderForPaymentIntent(db, input.paymentIntentId);
  if (!order) {
    return "ignored";
  }

  const events = createShopDomainEventPublisher(domainEventMode);
  return db.transaction(async (tx) => {
    const [claim] = await tx
      .insert(shopProcessedPaymentEvent)
      .values({ eventId: input.eventId, source: "stripe" })
      .onConflictDoNothing()
      .returning({ eventId: shopProcessedPaymentEvent.eventId });
    if (!claim) return "duplicate";

    let [refund] = await tx
      .select({
        id: shopRefund.id,
        status: shopRefund.status,
        stripeRefundId: shopRefund.stripeRefundId,
        settledOutsideAt: shopRefund.settledOutsideAt,
        reversedAt: shopRefund.reversedAt,
        submitGeneration: shopRefund.submitGeneration,
      })
      .from(shopRefund)
      .where(eq(shopRefund.stripeRefundId, input.stripeRefundId))
      .limit(1);

    if (!refund && input.shopRefundId) {
      [refund] = await tx
        .select({
          id: shopRefund.id,
          status: shopRefund.status,
          stripeRefundId: shopRefund.stripeRefundId,
          settledOutsideAt: shopRefund.settledOutsideAt,
          reversedAt: shopRefund.reversedAt,
          submitGeneration: shopRefund.submitGeneration,
        })
        .from(shopRefund)
        .where(and(eq(shopRefund.id, input.shopRefundId), eq(shopRefund.orderId, order.orderId)))
        .limit(1);
      // A late event about an earlier send (the one Stripe failed before staff retried) must not
      // fail or re-link the refund that was sent again since.
      if (refund && (input.shopRefundGeneration ?? 0) < refund.submitGeneration) {
        return "ignored";
      }
    }

    if (!refund) {
      const inserted = await tx
        .insert(shopRefund)
        .values({
          orderId: order.orderId,
          amountPence: input.amountPence,
          status: input.status === "succeeded" ? "succeeded" : "pending",
          stripeRefundId: input.stripeRefundId,
          source: "stripe_dashboard",
          idempotencyKey: `stripe:${input.stripeRefundId}`,
          requestedBySubjectId: "system:stripe-webhook",
          submittedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning({
          id: shopRefund.id,
          status: shopRefund.status,
          stripeRefundId: shopRefund.stripeRefundId,
          settledOutsideAt: shopRefund.settledOutsideAt,
          reversedAt: shopRefund.reversedAt,
          submitGeneration: shopRefund.submitGeneration,
        });
      refund = inserted[0];
      if (!refund) {
        [refund] = await tx
          .select({
            id: shopRefund.id,
            status: shopRefund.status,
            stripeRefundId: shopRefund.stripeRefundId,
            settledOutsideAt: shopRefund.settledOutsideAt,
            reversedAt: shopRefund.reversedAt,
            submitGeneration: shopRefund.submitGeneration,
          })
          .from(shopRefund)
          .where(
            or(
              eq(shopRefund.stripeRefundId, input.stripeRefundId),
              eq(shopRefund.idempotencyKey, `stripe:${input.stripeRefundId}`),
            ),
          )
          .limit(1);
      }
    }

    if (!refund) {
      throw new ShopPaymentWebhookError("refund_persist_failed", { retryable: true });
    }

    // Stripe can report a refund failed after it succeeded (the card issuer could not return it):
    // the money is back in LAX's Stripe balance. The status stays `succeeded` (what the order shows
    // as refunded is the Shop owner's call), but the reversal is recorded once, with an event, so
    // the books take back the refund's credit note instead of refunding it from clearing. A refund
    // staff settled outside Stripe went back another way and is left as it is.
    if (
      refund.status === "succeeded" &&
      input.status === "failed" &&
      refund.settledOutsideAt == null &&
      refund.reversedAt == null
    ) {
      await tx
        .update(shopRefund)
        .set({ reversedAt: new Date() })
        .where(and(eq(shopRefund.id, refund.id), isNull(shopRefund.reversedAt)));
      // The payout waits for finance to look again: usually nothing comes off the artist.
      await reconcileRefundAdjustments(tx as Database, refund.id);
      await events.insertInTransaction(tx as Database, {
        aggregateType: "shop_refund",
        aggregateId: refund.id,
        eventType: "shop.refund.reversed",
        producer: "shop-api",
        payload: { schemaVersion: 1, refundId: refund.id, orderId: order.orderId },
      });
      return "processed";
    }

    const nextStatus = mergeRefundStatus(refund.status as RefundStatus, input.status);
    const needsStripeId =
      refund.stripeRefundId === null || refund.stripeRefundId !== input.stripeRefundId;
    if (nextStatus !== refund.status || needsStripeId) {
      await tx
        .update(shopRefund)
        .set({
          status: nextStatus,
          stripeRefundId: input.stripeRefundId,
          updatedAt: new Date(),
        })
        .where(eq(shopRefund.id, refund.id));
    }

    const { succeededTotal } = await recomputeOrderRefundStatus(
      tx as Database,
      order.orderId,
      order.totalPence,
    );

    // The artist's payout follows the refund as it now stands, whichever event reported it: held
    // while the refund is on its way or failed, waiting for review once it has gone through.
    await reconcileRefundAdjustments(tx as Database, refund.id);

    if (input.status === "succeeded") {
      await applyFramingEffectsForRefund(
        tx as Database,
        order.orderId,
        order.totalPence,
        succeededTotal,
      );

      await events.insertInTransaction(tx as Database, {
        aggregateType: "shop_refund",
        aggregateId: refund.id,
        eventType: "shop.refund.completed",
        producer: "shop-api",
        payload: {
          schemaVersion: 1,
          refundId: refund.id,
          orderId: order.orderId,
          status: "succeeded",
        },
      });

      if (options?.notifications) {
        await options.notifications.queueRefundIssued(tx as Database, {
          idempotencyKey: `refund-email:${input.stripeRefundId}`,
          identitySubjectId: order.identitySubjectId,
          fallbackEmail: null,
          orderId: order.orderId,
          orderReference: order.reference,
          amountPence: input.amountPence,
        });
      }
    }

    return "processed";
  });
}
