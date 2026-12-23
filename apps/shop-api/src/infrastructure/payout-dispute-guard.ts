import type { Database } from "@auction/db";
import { shopDispute, shopOrderLine, shopPayoutLedger } from "@auction/db/schema";
import { and, eq, exists, not } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

/**
 * True for a payout line whose order has a dispute that is still open. The payout ledger keeps a
 * single `blockedReason`, so a dispute block can be overwritten by another step (delivery being
 * recorded, a refund settling). Money is therefore never released on that column alone: every
 * path that moves a payout towards the artist or collector also requires this to be absent.
 */
export function payoutHasOpenDispute(db: Pick<Database, "select">): SQL {
  return exists(
    db
      .select({ one: shopDispute.id })
      .from(shopOrderLine)
      .innerJoin(shopDispute, eq(shopDispute.orderId, shopOrderLine.orderId))
      .where(
        and(eq(shopOrderLine.id, shopPayoutLedger.orderLineId), eq(shopDispute.status, "opened")),
      ),
  );
}

export function payoutHasNoOpenDispute(db: Pick<Database, "select">): SQL {
  return not(payoutHasOpenDispute(db));
}
