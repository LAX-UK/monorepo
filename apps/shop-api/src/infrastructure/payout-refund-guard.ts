import type { Database } from "@auction/db";
import { shopPayoutLedger, shopPayoutRefundAdjustment } from "@auction/db/schema";
import { and, eq, exists, inArray, not } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { HOLDING_REFUND_ADJUSTMENT_STATUSES } from "../domain/payout-holds.js";

/**
 * True for a payout with a refund adjustment still waiting for the refund to go through, failed,
 * or waiting for finance to review it. Like the dispute guard, money is never released on the
 * payout's `blockedReason` alone: every path that moves a payout towards the artist also
 * requires this to be absent, so one hold can never be overwritten by another.
 */
export function payoutHasRefundToReview(db: Pick<Database, "select">): SQL {
  return exists(
    db
      .select({ one: shopPayoutRefundAdjustment.id })
      .from(shopPayoutRefundAdjustment)
      .where(
        and(
          eq(shopPayoutRefundAdjustment.payoutId, shopPayoutLedger.id),
          inArray(shopPayoutRefundAdjustment.status, [...HOLDING_REFUND_ADJUSTMENT_STATUSES]),
        ),
      ),
  );
}

export function payoutHasNoRefundToReview(db: Pick<Database, "select">): SQL {
  return not(payoutHasRefundToReview(db));
}
