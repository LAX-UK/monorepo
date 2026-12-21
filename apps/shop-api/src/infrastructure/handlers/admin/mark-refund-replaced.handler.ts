import { shopRefund } from "@auction/db/schema";
import {
  REFUND_REPLACED_NOTE_MAX_LENGTH,
  REFUND_REPLACED_NOTE_REQUIRED_MESSAGE,
  REFUND_REPLACEMENT_ALREADY_USED_MESSAGE,
  SHOP_API_ERROR_CODES,
  refundReplacementTooSmallMessage,
} from "@auction/shop-contracts";
import { eq } from "drizzle-orm";
import { withAdminIdempotency } from "../../../application/admin/with-admin-idempotency.js";
import type { ShopUnitOfWorkFactory } from "../../../application/ports/shop-unit-of-work.js";
import { ShopApiError, notFound } from "../../../errors/shop-api-error.js";
import { shopPhaseDbSession } from "../../drizzle-shop-transaction-effects.js";
import { reconcileRefundAdjustments } from "../../refund-adjustments.js";

export type MarkRefundReplacedCommand = {
  /** The failed refund being closed. */
  refundId: string;
  /** The later refund of the same order that took its place. */
  replacedByRefundId: string;
  /** What replaced it, for the record. */
  note: string;
  actorSubjectId: string;
  idempotencyKey: string;
  now?: Date;
};

function pounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

export type MarkRefundReplacedResult = { refundId: string; status: "cancelled" };

function invalid(message: string): never {
  throw new ShopApiError(SHOP_API_ERROR_CODES.VALIDATION, message, 400);
}

function conflict(message: string): never {
  throw new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, message, 409);
}

/**
 * Closes a failed refund because staff made another refund instead. The failed one becomes
 * `cancelled`, which releases the hold it kept on the artist's payout: the new refund has its own
 * hold. Only a failed refund qualifies (a pending one may still go through, a succeeded one is
 * already paid), and what replaces it must be a later refund of the same order that is pending or
 * has succeeded, so closing it never leaves the customer unrefunded. The replacement must be at
 * least as large as the failed refund, and one replacement closes one failed refund.
 */
export function createMarkRefundReplacedHandler(deps: {
  uow: ShopUnitOfWorkFactory;
}): (command: MarkRefundReplacedCommand) => Promise<MarkRefundReplacedResult> {
  return async (command) => {
    const now = command.now ?? new Date();
    const note = command.note.trim();
    return deps.uow.run(async (tx) =>
      withAdminIdempotency({
        tx,
        commandType: "refund.replaced",
        idempotencyKey: command.idempotencyKey,
        actorSubjectId: command.actorSubjectId,
        requestPayload: {
          refundId: command.refundId,
          replacedByRefundId: command.replacedByRefundId,
          note,
        },
        run: async () => {
          if (!note) invalid(REFUND_REPLACED_NOTE_REQUIRED_MESSAGE);
          if (note.length > REFUND_REPLACED_NOTE_MAX_LENGTH) invalid("The note is too long");
          if (command.replacedByRefundId === command.refundId) {
            invalid("A refund cannot replace itself");
          }
          const db = shopPhaseDbSession(tx);
          // Both rows are locked, in id order, so two people closing refunds at once cannot cross.
          const ids = [command.refundId, command.replacedByRefundId].sort();
          const rows = [];
          for (const id of ids) {
            const [row] = await db
              .select({
                id: shopRefund.id,
                orderId: shopRefund.orderId,
                orderLineId: shopRefund.orderLineId,
                amountPence: shopRefund.amountPence,
                status: shopRefund.status,
                createdAt: shopRefund.createdAt,
                reversedAt: shopRefund.reversedAt,
              })
              .from(shopRefund)
              .where(eq(shopRefund.id, id))
              .for("update")
              .limit(1);
            if (row) rows.push(row);
          }
          const refund = rows.find((row) => row.id === command.refundId);
          if (!refund) throw notFound("Refund");
          const replacement = rows.find((row) => row.id === command.replacedByRefundId);
          if (!replacement) throw notFound("The refund you chose");
          if (refund.status !== "failed") {
            conflict(
              refund.status === "pending"
                ? "This refund is still being sent. Wait for it to fail, or let it go through"
                : "Only a failed refund can be marked as replaced by another refund",
            );
          }
          if (replacement.orderId !== refund.orderId) {
            invalid("The refund you chose belongs to another order");
          }
          if (replacement.createdAt.getTime() <= refund.createdAt.getTime()) {
            invalid("The refund you chose must be a later one");
          }
          if (
            (replacement.status !== "pending" && replacement.status !== "succeeded") ||
            replacement.reversedAt !== null
          ) {
            conflict(
              "The refund you chose is not being sent or paid, so it cannot replace this one",
            );
          }

          if (replacement.amountPence < refund.amountPence) {
            invalid(refundReplacementTooSmallMessage(pounds(refund.amountPence)));
          }
          // Read under the replacement's row lock, so two people cannot both claim it.
          const [alreadyUsed] = await db
            .select({ id: shopRefund.id })
            .from(shopRefund)
            .where(eq(shopRefund.replacedByRefundId, replacement.id))
            .limit(1);
          if (alreadyUsed) conflict(REFUND_REPLACEMENT_ALREADY_USED_MESSAGE);

          await db
            .update(shopRefund)
            .set({ status: "cancelled", replacedByRefundId: replacement.id, updatedAt: now })
            .where(eq(shopRefund.id, refund.id));
          // The failed refund no longer holds the payout; the replacement's own row does.
          await reconcileRefundAdjustments(db, refund.id);

          await tx.audit.append({
            actorSubjectId: command.actorSubjectId,
            capability: "refund.write",
            action: "refund_replaced",
            targetType: "shop_refund",
            targetId: refund.id,
            afterJson: {
              orderId: refund.orderId,
              amountPence: refund.amountPence,
              ...(refund.orderLineId ? { orderLineId: refund.orderLineId } : {}),
              replacedByRefundId: replacement.id,
              replacedByAmountPence: replacement.amountPence,
              replacedByCreatedAt: replacement.createdAt.toISOString(),
              note,
            },
          });

          return { refundId: refund.id, status: "cancelled" as const };
        },
      }),
    );
  };
}
