import type { Database } from "@auction/db";
import { marketingEventOutbox } from "@auction/db/schema";
import type { MarketingEvent, PublishOutcome } from "@auction/types";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import {
  type IMarketingEventOutboxWorker,
  MARKETING_OUTBOX_MAX_ATTEMPTS,
  type MarketingFailureOutcome,
} from "../interfaces/marketing-event-outbox.worker.js";

const STUCK_AFTER_MS = 60_000;
const CLAIMED_STALE_MS = 10 * 60_000;

type ClaimedRow = {
  id: string;
  event_id: string;
  name: string;
  payload: MarketingEvent;
  attempts: number;
};

function rowsFromExecuteResult(result: unknown): ClaimedRow[] {
  if (Array.isArray(result)) return result as ClaimedRow[];
  if (result && typeof result === "object" && "rows" in result) {
    return (result as { rows?: ClaimedRow[] }).rows ?? [];
  }
  return [];
}

/**
 * A withdrawal marks the person's claimed rows `skipped` (see the API's outbox repository). That
 * is the stop request, so nothing here may move a row back to `pending` or `failed` unless it is
 * still `claimed`: every write below that reopens or fails a row says `state = 'claimed'`.
 */
export class DrizzleMarketingEventOutboxWorker implements IMarketingEventOutboxWorker {
  constructor(private readonly db: Database) {}

  async claimSingle(eventId: string): Promise<boolean> {
    const result = await this.db
      .update(marketingEventOutbox)
      .set({ state: "claimed", claimedAt: new Date() })
      .where(
        and(eq(marketingEventOutbox.eventId, eventId), eq(marketingEventOutbox.state, "pending")),
      )
      .returning({ id: marketingEventOutbox.id });
    return result.length > 0;
  }

  async isClaimed(eventId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: marketingEventOutbox.id })
      .from(marketingEventOutbox)
      .where(
        and(eq(marketingEventOutbox.eventId, eventId), eq(marketingEventOutbox.state, "claimed")),
      )
      .limit(1);
    return row !== undefined;
  }

  async claimStuckBatch(batchSize: number): Promise<MarketingEvent[]> {
    const stuckBefore = new Date(Date.now() - STUCK_AFTER_MS);
    const staleBefore = new Date(Date.now() - CLAIMED_STALE_MS);

    await this.db
      .update(marketingEventOutbox)
      .set({ state: "pending", claimedAt: null })
      .where(
        and(
          eq(marketingEventOutbox.state, "claimed"),
          lt(marketingEventOutbox.claimedAt, staleBefore),
        ),
      );

    return this.db.transaction(async (tx) => {
      const selected = await tx.execute(sql`
        SELECT id, event_id, name, payload, attempts
        FROM marketing_event_outbox
        WHERE state = 'pending'
          AND created_at < ${stuckBefore}
          AND attempts < ${MARKETING_OUTBOX_MAX_ATTEMPTS}
        ORDER BY created_at
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `);

      const rows = rowsFromExecuteResult(selected);
      if (rows.length === 0) return [];

      const ids = rows.map((r) => r.id);
      await tx
        .update(marketingEventOutbox)
        .set({ state: "claimed", claimedAt: new Date() })
        .where(inArray(marketingEventOutbox.id, ids));

      return rows.map((r) => r.payload as MarketingEvent);
    });
  }

  async applyPublishOutcome(
    event: MarketingEvent,
    outcome: PublishOutcome,
  ): Promise<MarketingFailureOutcome | null> {
    if (outcome.status === "sent") {
      await this.db
        .update(marketingEventOutbox)
        .set({ state: "sent", sentAt: new Date(), lastError: null })
        // Only a claimed row becomes sent: one skipped by a withdrawal stays skipped.
        .where(
          and(
            eq(marketingEventOutbox.eventId, event.eventId),
            eq(marketingEventOutbox.state, "claimed"),
          ),
        );
      return null;
    }

    if (outcome.status === "skipped") {
      await this.db
        .update(marketingEventOutbox)
        .set({ state: "skipped", lastError: outcome.reason, sentAt: null, claimedAt: null })
        .where(
          and(
            eq(marketingEventOutbox.eventId, event.eventId),
            eq(marketingEventOutbox.state, "claimed"),
          ),
        );
      return null;
    }

    const [row] = await this.db
      .select()
      .from(marketingEventOutbox)
      .where(eq(marketingEventOutbox.eventId, event.eventId))
      .limit(1);

    const nextAttempts = (row?.attempts ?? 0) + 1;
    const attemptsExceeded = nextAttempts >= MARKETING_OUTBOX_MAX_ATTEMPTS;
    const retryable = outcome.retryable && !attemptsExceeded;

    if (row) {
      // Only a row still claimed is reopened or failed. One skipped by a withdrawal while it was
      // claimed stays skipped, and the retry is dropped.
      const written = await this.db
        .update(marketingEventOutbox)
        .set({
          state: retryable ? "pending" : "failed",
          lastError: outcome.error.slice(0, 2000),
          attempts: nextAttempts,
          claimedAt: null,
        })
        .where(and(eq(marketingEventOutbox.id, row.id), eq(marketingEventOutbox.state, "claimed")))
        .returning({ id: marketingEventOutbox.id });
      if (written.length === 0) return null;
    }

    return { nextAttempts, attemptsExceeded, shouldRetry: retryable };
  }

  async purgeStaleTerminal(staleBefore: Date): Promise<number> {
    const deleted = await this.db
      .delete(marketingEventOutbox)
      .where(
        and(
          inArray(marketingEventOutbox.state, ["sent", "skipped", "failed"]),
          lt(marketingEventOutbox.createdAt, staleBefore),
        ),
      )
      .returning({ id: marketingEventOutbox.id });
    return deleted.length;
  }
}
