import type { Database } from "@auction/db";
import { saleNotDeleted } from "@auction/db";
import { sale } from "@auction/db/schema";
import { and, eq } from "drizzle-orm";

/**
 * Lock order for anything that changes a sale together with its lots.
 *
 * 1. The sale row first (several sales in id order), taken with {@link lockSaleRow}.
 * 2. Then lot rows; when several are locked in one statement they are taken in id order.
 *
 * Bidding, the lot lifecycle and a plain lot edit lock a lot row only, so they cannot be part of a
 * cycle. The lock is FOR NO KEY UPDATE: it queues writers of the same sale, and does not conflict
 * with the key-share lock a lot takes on its sale when it is pointed at it, so a lot edit that
 * already holds its own lock never waits on a sale-lock holder that is waiting for that lot.
 *
 * Paths that follow the rule: attach, detach, add lot, lot-form sale change, lot delete, publish,
 * publish rollback, unpublish, sale end, sale delete and the "use sale premium" reset. A new path that locks both starts here.
 */
export async function lockSaleRow(
  db: Database,
  saleId: string,
): Promise<typeof sale.$inferSelect | null> {
  const rows = await db
    .select()
    .from(sale)
    .where(and(eq(sale.id, saleId), saleNotDeleted()))
    .for("no key update")
    .limit(1);
  return rows[0] ?? null;
}
