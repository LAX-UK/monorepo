import type { Database } from "@auction/db";
import {
  shopDispute,
  shopOrder,
  shopOrderLine,
  shopPayoutLedger,
  shopProcessedPaymentEvent,
} from "@auction/db/schema";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import type { ShopNotificationPublisher } from "../../../application/ports/shop-notification.publisher.js";
import type {
  StripeDisputeOutcome,
  StripeMoneyWebhookOutcome,
} from "../../../application/ports/stripe-money-webhook.types.js";
import { lockOrderPayouts, voidOpenAdjustmentsForPayouts } from "../../refund-adjustments.js";
import { createShopDomainEventPublisher } from "../../shop-domain-event-publisher.js";
import type { ShopDomainEventPublisherMode } from "../../shop-domain-event-publisher.js";

export type StripeDisputeWebhookInput = {
  eventId: string;
  stripeDisputeId: string;
  paymentIntentId: string;
  amountPence: number;
  status: "opened" | "closed";
  outcome?: StripeDisputeOutcome;
};

/**
 * The dispute row status for a webhook. The payout guard treats only `opened` as holding money, so
 * `won`, `lost` and a withdrawn inquiry (`closed`) release it, and a closing that needs staff
 * (`review`, or a closing with no recognised outcome) stays `opened` with `closedAt` recorded.
 */
function disputeRowStatus(
  input: Pick<StripeDisputeWebhookInput, "status" | "outcome">,
): "opened" | "won" | "lost" | "closed" {
  if (input.status !== "closed") return "opened";
  if (input.outcome === "won" || input.outcome === "lost") return input.outcome;
  if (input.outcome === "withdrawn") return "closed";
  return "opened";
}

function disputeAlertSuffix(input: Pick<StripeDisputeWebhookInput, "status" | "outcome">): string {
  if (input.outcome === "lost") return " (lost — clawback review)";
  if (input.status === "closed" && disputeRowStatus(input) === "opened") {
    return " (closed without a ruling — payout hold kept, staff to review)";
  }
  return "";
}

async function resolveShopOrderForPaymentIntent(
  db: Database,
  paymentIntentId: string,
): Promise<{ orderId: string } | null> {
  const [order] = await db
    .select({ id: shopOrder.id })
    .from(shopOrder)
    .where(eq(shopOrder.stripePaymentIntentId, paymentIntentId))
    .limit(1);
  if (!order) return null;
  return { orderId: order.id };
}

export async function handleStripeDisputeWebhook(
  db: Database,
  input: StripeDisputeWebhookInput,
  options: {
    domainEventMode: ShopDomainEventPublisherMode;
    notifications?: ShopNotificationPublisher;
    opsAlertEmail?: string | null;
  },
): Promise<StripeMoneyWebhookOutcome> {
  const order = await resolveShopOrderForPaymentIntent(db, input.paymentIntentId);
  if (!order) return "ignored";
  return recordStripeDisputeForOrder(db, order, input, options);
}

/**
 * Records a Stripe dispute on a Shop order already found: claims the event, keeps the dispute row,
 * blocks or releases the artist's payout and writes the dispute event, in one transaction. The
 * webhook finds the order by its payment intent first; the demo seed, whose orders were paid
 * without Stripe, names its order directly so the same rows and event are written.
 */
export async function recordStripeDisputeForOrder(
  db: Database,
  order: { orderId: string },
  input: Omit<StripeDisputeWebhookInput, "paymentIntentId"> & { paymentIntentId?: string },
  options: {
    domainEventMode: ShopDomainEventPublisherMode;
    notifications?: ShopNotificationPublisher;
    opsAlertEmail?: string | null;
  },
): Promise<StripeMoneyWebhookOutcome> {
  const events = createShopDomainEventPublisher(options.domainEventMode);
  return db.transaction(async (tx) => {
    const [claim] = await tx
      .insert(shopProcessedPaymentEvent)
      .values({ eventId: input.eventId, source: "stripe" })
      .onConflictDoNothing()
      .returning({ eventId: shopProcessedPaymentEvent.eventId });
    if (!claim) return "duplicate";

    const disputeStatus = disputeRowStatus(input);

    const [disputeRow] = await tx
      .insert(shopDispute)
      .values({
        orderId: order.orderId,
        stripeDisputeId: input.stripeDisputeId,
        amountPence: input.amountPence,
        status: disputeStatus,
        ...(input.status === "closed" ? { closedAt: new Date() } : {}),
      })
      .onConflictDoUpdate({
        target: shopDispute.stripeDisputeId,
        set: {
          status: disputeStatus,
          ...(input.status === "closed" ? { closedAt: new Date() } : {}),
        },
        // A closed dispute is final: a late or repeated event for it must not reopen it or
        // re-block the payout.
        setWhere: eq(shopDispute.status, "opened"),
      })
      .returning({ id: shopDispute.id });

    if (!disputeRow) return "ignored";

    const lineIds = (
      await tx
        .select({ id: shopOrderLine.id })
        .from(shopOrderLine)
        .where(eq(shopOrderLine.orderId, order.orderId))
    ).map((row) => row.id);

    if (lineIds.length > 0) {
      // The order's payouts are locked in id order before any is changed, the same order a refund
      // settling on them uses, so the two can never wait on each other.
      await lockOrderPayouts(tx as Database, order.orderId);
      if (input.status === "closed" && (input.outcome === "won" || input.outcome === "withdrawn")) {
        await tx
          .update(shopPayoutLedger)
          .set({ blockedReason: null })
          .where(
            and(
              inArray(shopPayoutLedger.orderLineId, lineIds),
              eq(shopPayoutLedger.blockedReason, "dispute"),
            ),
          );
      } else if (input.status === "closed" && input.outcome === "lost") {
        await tx
          .update(shopPayoutLedger)
          .set({ blockedReason: "clawback" })
          .where(
            and(
              inArray(shopPayoutLedger.orderLineId, lineIds),
              eq(shopPayoutLedger.status, "paid"),
            ),
          );
        const cancelled = await tx
          .update(shopPayoutLedger)
          .set({ status: "cancelled", blockedReason: "dispute_lost" })
          .where(
            and(
              inArray(shopPayoutLedger.orderLineId, lineIds),
              inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
            ),
          )
          .returning({ id: shopPayoutLedger.id });
        // No refund review can change what the artist is owed on a payout cancelled now, so none
        // is left waiting. A payout already paid keeps its review open.
        await voidOpenAdjustmentsForPayouts(
          tx as Database,
          cancelled.map((row) => row.id),
          "dispute_lost",
        );
      } else if (input.status === "opened") {
        await tx
          .update(shopPayoutLedger)
          .set({ blockedReason: "dispute" })
          .where(
            and(
              inArray(shopPayoutLedger.orderLineId, lineIds),
              inArray(shopPayoutLedger.status, ["pending_refund_period", "due"]),
              or(isNull(shopPayoutLedger.blockedReason), eq(shopPayoutLedger.blockedReason, "")),
            ),
          );
      }
    }

    if (input.status === "closed") {
      await events.insertInTransaction(tx as Database, {
        aggregateType: "shop_dispute",
        aggregateId: disputeRow.id,
        eventType: "shop.dispute.closed",
        producer: "shop-api",
        payload: {
          schemaVersion: 1,
          disputeId: disputeRow.id,
          orderId: order.orderId,
          status: disputeStatus === "opened" ? "closed" : disputeStatus,
          outcome: input.outcome ?? "review",
        },
      });
    } else {
      await events.insertInTransaction(tx as Database, {
        aggregateType: "shop_dispute",
        aggregateId: disputeRow.id,
        eventType: "shop.dispute.opened",
        producer: "shop-api",
        payload: {
          schemaVersion: 1,
          disputeId: disputeRow.id,
          orderId: order.orderId,
          stripeDisputeId: input.stripeDisputeId,
        },
      });
    }

    const opsEmail = options.opsAlertEmail?.trim();
    if (options.notifications && opsEmail?.includes("@")) {
      await options.notifications.queueCheckoutOpsAlert(tx as Database, {
        idempotencyKey: `dispute:${input.eventId}`,
        opsEmail,
        alertKind: "Shop Stripe dispute",
        orderId: order.orderId,
        detail: `Dispute ${input.stripeDisputeId}${
          input.paymentIntentId ? ` on payment intent ${input.paymentIntentId}` : ""
        }${disputeAlertSuffix(input)}`,
      });
    }

    return "processed";
  });
}
