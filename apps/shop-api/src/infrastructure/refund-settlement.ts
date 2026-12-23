import type { Database } from "@auction/db";
import { shopFramingTask, shopOrder, shopOrderLine, shopRefund } from "@auction/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  allocateOrderLevelRefundsToLines,
  computeEffectiveLineRefundedPence,
} from "../domain/refund-allocation.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

export { allocateOrderLevelRefundsToLines, computeEffectiveLineRefundedPence };

/*
 * What a refund that has really reached the customer does to the order's framing work. Shared by
 * the payment provider's webhook and by finance confirming a refund made elsewhere, so the two
 * can never disagree. What it does to the artist's payout is `reconcileRefundAdjustments`
 * (./refund-adjustments.ts). A refund never changes the edition's stock: only a returned item
 * going back on sale does that.
 */

/** Who the audit names when a refund the payment provider reports cancels a frame's task. */
const SETTLEMENT_ACTOR = "system:refund-settlement";

function deriveOrderRefundStatus(
  orderTotalPence: number,
  succeededRefundTotal: number,
): "paid" | "partially_refunded" | "refunded" {
  if (succeededRefundTotal <= 0) return "paid";
  if (succeededRefundTotal >= orderTotalPence) return "refunded";
  return "partially_refunded";
}

export async function recomputeOrderRefundStatus(
  tx: Database,
  orderId: string,
  orderTotalPence: number,
) {
  const refundRows = await tx
    .select({ amountPence: shopRefund.amountPence, status: shopRefund.status })
    .from(shopRefund)
    .where(eq(shopRefund.orderId, orderId));
  const succeededTotal = refundRows
    .filter((row) => row.status === "succeeded")
    .reduce((sum, row) => sum + row.amountPence, 0);
  const nextStatus = deriveOrderRefundStatus(orderTotalPence, succeededTotal);
  await tx.update(shopOrder).set({ status: nextStatus }).where(eq(shopOrder.id, orderId));
  return { nextStatus, succeededTotal };
}

export async function applyFramingEffectsForRefund(
  tx: Database,
  orderId: string,
  orderTotalPence: number,
  succeededTotal: number,
): Promise<void> {
  const lines = await tx
    .select({
      id: shopOrderLine.id,
      unitPricePence: shopOrderLine.unitPricePence,
      kind: shopOrderLine.kind,
    })
    .from(shopOrderLine)
    .where(eq(shopOrderLine.orderId, orderId));
  if (lines.length === 0) return;

  const refundRows = await tx
    .select({
      amountPence: shopRefund.amountPence,
      orderLineId: shopRefund.orderLineId,
    })
    .from(shopRefund)
    .where(and(eq(shopRefund.orderId, orderId), eq(shopRefund.status, "succeeded")));

  const effectiveByLine = computeEffectiveLineRefundedPence(lines, refundRows);
  const orderFullyRefunded = succeededTotal >= orderTotalPence;

  // A frame that has been refunded in full, alone or with its order, is not made. Refunds made
  // through LAX already cancel the task when they are requested; this covers one the payment
  // provider reports from outside.
  const refundedFrameLineIds = lines
    .filter(
      (line) =>
        line.kind === "framing" &&
        (orderFullyRefunded || (effectiveByLine.get(line.id) ?? 0) >= line.unitPricePence),
    )
    .map((line) => line.id);
  if (refundedFrameLineIds.length > 0) {
    const cancelled = await tx
      .update(shopFramingTask)
      .set({
        status: "cancelled",
        version: sql`${shopFramingTask.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          inArray(shopFramingTask.orderLineId, refundedFrameLineIds),
          inArray(shopFramingTask.status, ["queued", "framing", "framed"]),
        ),
      )
      .returning({ id: shopFramingTask.id });
    for (const task of cancelled) {
      await insertShopAdminAudit(tx, {
        actorSubjectId: SETTLEMENT_ACTOR,
        capability: "refund.write",
        action: "cancel_framing_task",
        targetType: "shop_framing_task",
        targetId: task.id,
        afterJson: { status: "cancelled", reason: "refund_settled" },
      });
    }
  }
}
