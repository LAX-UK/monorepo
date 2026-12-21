import { shopFramingTask, shopOrder, shopOrderLine, shopRefund } from "@auction/db/schema";
import {
  type AdminRefundReason,
  REFUND_PURPOSE_REQUIRED_MESSAGE,
  SHOP_API_ERROR_CODES,
  deliveryRefundCapMessage,
} from "@auction/shop-contracts";
import {
  framingRefundBlock,
  parseFramingTaskStatus,
  remainingRefundablePence,
} from "@auction/shop-domain";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { operatorContextAuditFields } from "../../../application/admin/operator-context.js";
import { withAdminIdempotency } from "../../../application/admin/with-admin-idempotency.js";
import type { ShopUnitOfWorkFactory } from "../../../application/ports/shop-unit-of-work.js";
import type { RefundPurpose } from "../../../domain/refund-split.js";
import { ShopApiError, notFound } from "../../../errors/shop-api-error.js";
import { shopPhaseDbSession } from "../../drizzle-shop-transaction-effects.js";
import { reconcileRefundAdjustments } from "../../refund-adjustments.js";
import {
  cancelFramingTasksForLines,
  framingLineIdsOfOrder,
  refundFrameWithPrint,
} from "./framing-refund.js";
import { loadOrderRefunds } from "./load-order-refunds.js";
import {
  type GalleryRefundInput,
  galleryRefundSettlement,
  settleRefundOutsideLax,
} from "./refund-settled-outside.js";

export type RequestRefundCommand = {
  orderId: string;
  orderLineId?: string;
  amountPence: number;
  actorSubjectId: string;
  idempotencyKey: string;
  /** Why staff refunded; kept in the audit entry for the order's timeline. */
  reason?: AdminRefundReason;
  note?: string;
  /**
   * What the refund is for. Staff say `delivery` to refund the delivery charge. When the caller
   * does not say, it follows from what was refunded: a frame, an item, everything that is left,
   * or goodwill. A refund of part of the order that is none of these is refused.
   */
  purpose?: RefundPurpose;
  /** A gallery sale only: how the gallery paid the refund. Required for one, refused otherwise. */
  galleryRefund?: GalleryRefundInput;
  operatorContext?: import("../../../application/admin/operator-context.js").ShopOperatorContext;
};

export type RequestRefundResult = {
  refundId: string;
  /** `succeeded` for a gallery sale's refund, paid at the gallery and recorded as settled. */
  status: "pending" | "succeeded";
  /** What was refunded for the frame sold with the print, in pence; 0 when the refund took none. */
  framingRefundPence: number;
};

function pounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

/** What a refund is for, from what it refunds, when staff did not say. */
function inferRefundPurpose(input: {
  lineKind: string | undefined;
  reason: AdminRefundReason | undefined;
  refundsEverythingLeft: boolean;
}): RefundPurpose {
  if (input.lineKind === "framing") return "frame";
  if (input.lineKind !== undefined) return "item";
  if (input.reason === "goodwill") return "goodwill";
  return input.refundsEverythingLeft ? "whole_order" : "not_stated";
}

export function createRequestRefundHandler(deps: {
  uow: ShopUnitOfWorkFactory;
}): (command: RequestRefundCommand) => Promise<RequestRefundResult> {
  return async (command) =>
    deps.uow.run(async (tx) =>
      withAdminIdempotency({
        tx,
        commandType: "refund.request",
        idempotencyKey: command.idempotencyKey,
        actorSubjectId: command.actorSubjectId,
        requestPayload: command,
        run: async () => {
          const [order] = await shopPhaseDbSession(tx)
            .select({
              id: shopOrder.id,
              status: shopOrder.status,
              totalPence: shopOrder.totalPence,
              deliveryPence: shopOrder.fulfilmentSurchargePence,
            })
            .from(shopOrder)
            .where(eq(shopOrder.id, command.orderId))
            .for("update")
            .limit(1);
          if (!order) {
            throw notFound("Order");
          }
          if (order.status !== "paid" && order.status !== "partially_refunded") {
            throw new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, "Order is not refundable", 409);
          }
          const gallery = await galleryRefundSettlement(tx, order.id, command.galleryRefund);
          let line:
            | { id: string; unitPricePence: number; kind: string; editionId: string | null }
            | undefined;
          if (command.orderLineId) {
            [line] = await shopPhaseDbSession(tx)
              .select({
                id: shopOrderLine.id,
                unitPricePence: shopOrderLine.unitPricePence,
                kind: shopOrderLine.kind,
                editionId: shopOrderLine.editionId,
              })
              .from(shopOrderLine)
              .where(
                and(
                  eq(shopOrderLine.id, command.orderLineId),
                  eq(shopOrderLine.orderId, command.orderId),
                ),
              )
              .limit(1);
            if (!line) {
              throw new ShopApiError(
                SHOP_API_ERROR_CODES.VALIDATION,
                "Order line does not belong to order",
                400,
              );
            }
            if (line.kind === "framing") {
              // A frame already being made is not refunded as an unused item.
              const [task] = await shopPhaseDbSession(tx)
                .select({ status: shopFramingTask.status })
                .from(shopFramingTask)
                .where(eq(shopFramingTask.orderLineId, line.id))
                .for("update")
                .limit(1);
              if (task && framingRefundBlock(parseFramingTaskStatus(task.status))) {
                throw new ShopApiError(
                  SHOP_API_ERROR_CODES.CONFLICT,
                  "This frame is already being made, so it cannot be refunded as unused",
                  409,
                );
              }
            }
          }
          const orderLines = await shopPhaseDbSession(tx)
            .select({ orderLineId: shopOrderLine.id, totalPence: shopOrderLine.unitPricePence })
            .from(shopOrderLine)
            .where(eq(shopOrderLine.orderId, command.orderId));
          const refunds = await loadOrderRefunds(shopPhaseDbSession(tx), command.orderId);
          const lineTotal = command.orderLineId
            ? orderLines.find((line) => line.orderLineId === command.orderLineId)?.totalPence
            : undefined;
          const remaining = remainingRefundablePence({
            orderTotalPence: order.totalPence,
            ...(lineTotal !== undefined ? { lineTotalPence: lineTotal } : {}),
            refunds,
            orderLines,
            ...(command.orderLineId ? { orderLineId: command.orderLineId } : {}),
          });
          if (command.amountPence > remaining) {
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.VALIDATION,
              "Refund amount exceeds remaining refundable balance",
              400,
            );
          }
          if (command.purpose === "delivery") {
            if (command.orderLineId) {
              throw new ShopApiError(
                SHOP_API_ERROR_CODES.VALIDATION,
                "Delivery is refunded on its own, not with an item",
                400,
              );
            }
            if (order.deliveryPence <= 0) {
              throw new ShopApiError(
                SHOP_API_ERROR_CODES.VALIDATION,
                "This order had no delivery charge",
                400,
              );
            }
            const deliveryRefunded = await shopPhaseDbSession(tx)
              .select({ amountPence: shopRefund.amountPence })
              .from(shopRefund)
              .where(
                and(
                  eq(shopRefund.orderId, command.orderId),
                  eq(shopRefund.purpose, "delivery"),
                  inArray(shopRefund.status, ["pending", "succeeded"]),
                  // Money the bank sent back is not refunded.
                  isNull(shopRefund.reversedAt),
                ),
              );
            const deliveryLeft = Math.max(
              0,
              order.deliveryPence - deliveryRefunded.reduce((sum, row) => sum + row.amountPence, 0),
            );
            if (deliveryLeft === 0) {
              throw new ShopApiError(
                SHOP_API_ERROR_CODES.CONFLICT,
                "Delivery has been refunded in full",
                409,
              );
            }
            if (command.amountPence > deliveryLeft) {
              throw new ShopApiError(
                SHOP_API_ERROR_CODES.VALIDATION,
                deliveryRefundCapMessage(pounds(deliveryLeft)),
                400,
              );
            }
          } else if (
            !command.orderLineId &&
            command.purpose === undefined &&
            command.amountPence < remaining &&
            command.reason !== "goodwill"
          ) {
            // Part of an order, with no item and no goodwill reason: nobody can say what it is for,
            // so the artist's payout could not be reviewed fairly.
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.VALIDATION,
              REFUND_PURPOSE_REQUIRED_MESSAGE,
              400,
            );
          }
          const [refund] = await shopPhaseDbSession(tx)
            .insert(shopRefund)
            .values({
              orderId: command.orderId,
              amountPence: command.amountPence,
              idempotencyKey: command.idempotencyKey,
              requestedBySubjectId: command.actorSubjectId,
              source: "admin",
              purpose:
                command.purpose ??
                inferRefundPurpose({
                  lineKind: line?.kind,
                  reason: command.reason,
                  refundsEverythingLeft: command.amountPence >= remaining,
                }),
              ...(command.orderLineId ? { orderLineId: command.orderLineId } : {}),
            })
            .returning({ id: shopRefund.id });
          if (!refund) {
            throw new Error("Failed to record refund");
          }
          // From this moment the artist's payout waits for the refund.
          await reconcileRefundAdjustments(shopPhaseDbSession(tx), refund.id);
          // The work on a frame ends with the refund that takes it back: the frame's own refund in
          // full, its print's refund in full (which takes the frame with it), or the whole order.
          // An order-level refund is not held back by a frame being made: it is a decision about
          // the sale, not about an unused item.
          let frameRefund: Awaited<ReturnType<typeof refundFrameWithPrint>> = null;
          if (line?.kind === "framing" && command.amountPence >= remaining) {
            await cancelFramingTasksForLines(tx, {
              frameLineIds: [line.id],
              actorSubjectId: command.actorSubjectId,
              reason: "frame_refunded",
            });
          } else if (line?.kind === "goods" && line.editionId && command.amountPence >= remaining) {
            frameRefund = await refundFrameWithPrint(tx, {
              orderId: command.orderId,
              orderTotalPence: order.totalPence,
              printLineId: line.id,
              source: "admin",
              idempotencyKey: command.idempotencyKey,
              actorSubjectId: command.actorSubjectId,
            });
          } else if (!line && command.amountPence >= remaining) {
            await cancelFramingTasksForLines(tx, {
              frameLineIds: await framingLineIdsOfOrder(shopPhaseDbSession(tx), command.orderId),
              actorSubjectId: command.actorSubjectId,
              reason: "order_refunded",
            });
          }
          await tx.audit.append({
            actorSubjectId: command.actorSubjectId,
            capability: "refund.write",
            action: "request_refund",
            targetType: "shop_refund",
            targetId: refund.id,
            afterJson: {
              orderId: command.orderId,
              amountPence: command.amountPence,
              ...(command.orderLineId ? { orderLineId: command.orderLineId } : {}),
              ...(frameRefund ? { frameRefundId: frameRefund.refundId } : {}),
              ...(command.purpose ? { purpose: command.purpose } : {}),
              ...(command.reason ? { reason: command.reason } : {}),
              ...(command.note ? { note: command.note } : {}),
              ...operatorContextAuditFields(command.operatorContext),
            },
          });
          await tx.events.append({
            aggregateType: "shop_refund",
            aggregateId: refund.id,
            eventType: "shop.refund.requested",
            payload: {
              schemaVersion: 1,
              refundId: refund.id,
              orderId: command.orderId,
              amountPence: command.amountPence,
            },
          });
          if (gallery) {
            // Paid back at the gallery: settled now, never sent to Stripe.
            for (const refundId of [refund.id, ...(frameRefund ? [frameRefund.refundId] : [])]) {
              await settleRefundOutsideLax(tx, {
                refundId,
                orderId: command.orderId,
                orderTotalPence: order.totalPence,
                ...gallery,
                actorSubjectId: command.actorSubjectId,
                now: new Date(),
              });
            }
          }
          return {
            refundId: refund.id,
            status: gallery ? ("succeeded" as const) : ("pending" as const),
            framingRefundPence: frameRefund?.amountPence ?? 0,
          };
        },
      }),
    );
}
