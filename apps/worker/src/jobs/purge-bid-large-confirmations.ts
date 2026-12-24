import { bidLargeConfirmationUse } from "@auction/db/schema";
import type { ITransactionRunner } from "@auction/persistence/interfaces";
import { asc, inArray, lt } from "drizzle-orm";

type Logger = {
  info: (obj: unknown, msg?: string) => void;
  warn: (obj: unknown, msg?: string) => void;
};

/**
 * How long a large-bid confirmation token is valid: ten minutes (bid limits design, "Confirmation
 * token"). Keep in step with `LARGE_BID_CONFIRMATION_TTL_MS` in `@auction/bidding-runtime`.
 * TODO: import that constant once the bid-limits guard has landed on main.
 */
export const LARGE_BID_CONFIRMATION_TTL_MS = 10 * 60 * 1000;

const DAY_MS = 86_400_000;

/**
 * Safety margin kept after a token has expired (30 days, as the design and migration 0449 state).
 * It covers clock skew and a longer TTL being set by mistake. Never less than one day.
 */
export const BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS = 30 * DAY_MS;

const DEFAULT_BATCH_SIZE = 500;
/** Bounds one run; the next day's run takes up what is left. */
const MAX_BATCHES_PER_RUN = 200;

/**
 * The moment a use must be older than to be deleted. The table has no expiry column, so a token's
 * expiry is its `used_at` plus the token TTL, a token never being used after it expires. A row is
 * removable when that expiry plus the margin is before `now`, that is `used_at < now - TTL - margin`.
 */
export function bidLargeConfirmationPurgeCutoff(
  now: Date,
  marginMs: number = BID_LARGE_CONFIRMATION_PURGE_MARGIN_MS,
  ttlMs: number = LARGE_BID_CONFIRMATION_TTL_MS,
): Date {
  if (!Number.isFinite(marginMs) || marginMs < DAY_MS) {
    throw new RangeError("Used confirmation tokens are kept for at least one day after expiry");
  }
  return new Date(now.getTime() - ttlMs - marginMs);
}

/**
 * Deletes the used-token records of large-bid confirmations whose token expired long ago, so the
 * table stops growing. A removed row cannot let a token be replayed: the token's signature has
 * expired and is refused first. Rows go in small batches and a run is bounded; running it again
 * changes nothing once nothing is due. It takes no row locks (`FOR UPDATE SKIP LOCKED` needs the
 * UPDATE privilege, and worker_app holds only SELECT and DELETE on this table); the daily job runs
 * once at a time and two overlapping deletes of the same row are harmless.
 */
export async function purgeBidLargeConfirmations(input: {
  transactionRunner: ITransactionRunner;
  log: Logger;
  now?: Date;
  batchSize?: number;
}): Promise<{ deleted: number; batches: number }> {
  const now = input.now ?? new Date();
  const batchSize = input.batchSize ?? DEFAULT_BATCH_SIZE;
  const cutoff = bidLargeConfirmationPurgeCutoff(now);
  let deleted = 0;
  let batches = 0;

  while (batches < MAX_BATCHES_PER_RUN) {
    const batch = await input.transactionRunner.runInTransaction((tx) =>
      tx
        .delete(bidLargeConfirmationUse)
        .where(
          inArray(
            bidLargeConfirmationUse.tokenId,
            tx
              .select({ id: bidLargeConfirmationUse.tokenId })
              .from(bidLargeConfirmationUse)
              .where(lt(bidLargeConfirmationUse.usedAt, cutoff))
              .orderBy(asc(bidLargeConfirmationUse.usedAt))
              .limit(batchSize),
          ),
        )
        .returning({ id: bidLargeConfirmationUse.tokenId }),
    );
    batches += 1;
    deleted += batch.length;
    if (batch.length < batchSize) break;
  }

  if (batches === MAX_BATCHES_PER_RUN) {
    input.log.warn(
      { deleted, batches },
      "purge-bid-large-confirmations: stopped at the batch limit",
    );
  }
  input.log.info(
    { deleted, batches, cutoff: cutoff.toISOString() },
    "purge-bid-large-confirmations: done",
  );
  return { deleted, batches };
}
