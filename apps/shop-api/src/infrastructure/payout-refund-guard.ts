import type { Database } from "@auction/db";
import { shopOrderLine, shopPayoutLedger, shopRefund } from "@auction/db/schema";
import { and, eq, exists, inArray, isNull, not, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

/**
 * True for a payout line with a refund that has not settled: one still `pending` with the payment
 * provider, or one that `failed` and staff have not yet retried or marked as refunded outside LAX.
 * A refund covers the payout's own line, or the whole order when it names no line. The payout
 * ledger keeps a single `blockedReason`, so money is never released on that column alone: every
 * path that moves a payout towards the artist also requires this to be absent.
 */
export function payoutHasUnsettledRefund(db: Pick<Database, "select">): SQL {
  return exists(
    db
      .select({ one: shopRefund.id })
      .from(shopOrderLine)
      .innerJoin(shopRefund, eq(shopRefund.orderId, shopOrderLine.orderId))
      .where(
        and(
          eq(shopOrderLine.id, shopPayoutLedger.orderLineId),
          inArray(shopRefund.status, ["pending", "failed"]),
          or(isNull(shopRefund.orderLineId), eq(shopRefund.orderLineId, shopOrderLine.id)),
        ),
      ),
  );
}

export function payoutHasNoUnsettledRefund(db: Pick<Database, "select">): SQL {
  return not(payoutHasUnsettledRefund(db));
}
