import { shopOrder, shopOrderLine, shopRefund } from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import { remainingRefundablePence } from "@auction/shop-domain";
import { eq } from "drizzle-orm";
import { withAdminIdempotency } from "../../../application/admin/with-admin-idempotency.js";
import type { PaymentRefundGateway } from "../../../application/ports/payment-refund.gateway.js";
import type { ShopUnitOfWorkFactory } from "../../../application/ports/shop-unit-of-work.js";
import { ShopApiError, notFound } from "../../../errors/shop-api-error.js";
import { shopPhaseDbSession } from "../../drizzle-shop-transaction-effects.js";
import { reconcileRefundAdjustments } from "../../refund-adjustments.js";
import { loadOrderRefunds } from "./load-order-refunds.js";

export type RetryRefundCommand = {
  refundId: string;
  actorSubjectId: string;
  idempotencyKey: string;
  now?: Date;
};

export type RetryRefundResult = { refundId: string; status: "pending" };

/**
 * Puts a failed refund back in the submission queue. The same refund row is reused.
 *
 * Two kinds of failure reach here. If LAX never got a Stripe refund (the submission itself gave
 * up), the row has no Stripe refund id and keeps its idempotency key: Stripe answers a repeat of
 * that request with the original result, so a refund that did go through is never doubled.
 *
 * If Stripe accepted the refund and failed it later, the row holds that Stripe refund id and the
 * submission job skips such rows, and Stripe would hand back the same failed refund for the same
 * key. So the retry first asks Stripe for the refund's state: still pending or already succeeded
 * means there is nothing to resend (the webhook settles it); failed or cancelled means the id is
 * released and the refund goes out again under a new idempotency key (the generation). The state
 * is checked before the transaction opens, and the transaction refuses if the row moved since.
 *
 * The retry is refused unless the refund still fits the order's balance without itself: staff may
 * have refunded the customer another way since it failed.
 */
export function createRetryRefundHandler(deps: {
  uow: ShopUnitOfWorkFactory;
  gateway?: PaymentRefundGateway;
}): (command: RetryRefundCommand) => Promise<RetryRefundResult> {
  return async (command) => {
    const now = command.now ?? new Date();
    const stripeRefundIdBefore = await deps.uow.run(async (tx) => {
      const [row] = await shopPhaseDbSession(tx)
        .select({ stripeRefundId: shopRefund.stripeRefundId, status: shopRefund.status })
        .from(shopRefund)
        .where(eq(shopRefund.id, command.refundId))
        .limit(1);
      return row?.status === "failed" ? row.stripeRefundId : null;
    });
    if (stripeRefundIdBefore !== null) {
      const state = deps.gateway
        ? await deps.gateway.retrieveRefund(stripeRefundIdBefore)
        : ({ ok: false, message: "Stripe is not available" } as const);
      if (!state.ok) {
        throw new ShopApiError(
          SHOP_API_ERROR_CODES.CONFLICT,
          "Could not confirm this refund with Stripe. Try again shortly.",
          409,
        );
      }
      if (state.state === "succeeded" || state.state === "pending") {
        throw new ShopApiError(
          SHOP_API_ERROR_CODES.CONFLICT,
          state.state === "succeeded"
            ? "Stripe reports this refund as succeeded, so it does not need to be sent again. It will settle from Stripe's update."
            : "Stripe reports this refund as still in progress, so it cannot be sent again yet.",
          409,
        );
      }
    }
    return deps.uow.run(async (tx) =>
      withAdminIdempotency({
        tx,
        commandType: "refund.retry",
        idempotencyKey: command.idempotencyKey,
        actorSubjectId: command.actorSubjectId,
        requestPayload: { refundId: command.refundId },
        run: async () => {
          const db = shopPhaseDbSession(tx);
          const [refund] = await db
            .select({
              id: shopRefund.id,
              orderId: shopRefund.orderId,
              orderLineId: shopRefund.orderLineId,
              amountPence: shopRefund.amountPence,
              status: shopRefund.status,
              submitAttempts: shopRefund.submitAttempts,
              stripeRefundId: shopRefund.stripeRefundId,
              submitGeneration: shopRefund.submitGeneration,
              lastError: shopRefund.lastError,
            })
            .from(shopRefund)
            .where(eq(shopRefund.id, command.refundId))
            .for("update")
            .limit(1);
          if (!refund) throw notFound("Refund");
          if (refund.status !== "failed") {
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.CONFLICT,
              "Only a failed refund can be retried",
              409,
            );
          }
          if (refund.stripeRefundId !== stripeRefundIdBefore) {
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.CONFLICT,
              "This refund changed while it was being retried. Reload and check it again.",
              409,
            );
          }
          const [order] = await db
            .select({ totalPence: shopOrder.totalPence, status: shopOrder.status })
            .from(shopOrder)
            .where(eq(shopOrder.id, refund.orderId))
            .for("update")
            .limit(1);
          if (!order) throw notFound("Order");
          if (order.status !== "paid" && order.status !== "partially_refunded") {
            throw new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, "Order is not refundable", 409);
          }

          const orderLines = await db
            .select({ orderLineId: shopOrderLine.id, totalPence: shopOrderLine.unitPricePence })
            .from(shopOrderLine)
            .where(eq(shopOrderLine.orderId, refund.orderId));
          // The refund being retried is not counted against itself; every other one is.
          const others = (await loadOrderRefunds(db, refund.orderId)).filter(
            (row) => row.refundId !== refund.id,
          );
          const lineTotal = refund.orderLineId
            ? orderLines.find((line) => line.orderLineId === refund.orderLineId)?.totalPence
            : undefined;
          const remaining = remainingRefundablePence({
            orderTotalPence: order.totalPence,
            ...(lineTotal !== undefined && refund.orderLineId
              ? { lineTotalPence: lineTotal, orderLineId: refund.orderLineId }
              : {}),
            refunds: others,
            orderLines,
          });
          if (refund.amountPence > remaining) {
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.CONFLICT,
              "Another refund already covers this amount",
              409,
            );
          }

          await db
            .update(shopRefund)
            .set({
              status: "pending",
              // Release the failed Stripe refund and send under a new idempotency key.
              ...(refund.stripeRefundId
                ? { stripeRefundId: null, submitGeneration: refund.submitGeneration + 1 }
                : {}),
              submitAttempts: 0,
              lastError: null,
              submittedAt: null,
              updatedAt: now,
            })
            .where(eq(shopRefund.id, refund.id));
          // The payout keeps waiting, now for the refund to go through again.
          await reconcileRefundAdjustments(db, refund.id);

          await tx.audit.append({
            actorSubjectId: command.actorSubjectId,
            capability: "refund.write",
            action: "retry_refund",
            targetType: "shop_refund",
            targetId: refund.id,
            afterJson: {
              orderId: refund.orderId,
              amountPence: refund.amountPence,
              ...(refund.orderLineId ? { orderLineId: refund.orderLineId } : {}),
              failedAttempts: refund.submitAttempts,
              ...(refund.stripeRefundId ? { releasedStripeRefundId: refund.stripeRefundId } : {}),
              ...(refund.lastError ? { lastError: refund.lastError.slice(0, 300) } : {}),
            },
          });

          return { refundId: refund.id, status: "pending" as const };
        },
      }),
    );
  };
}
