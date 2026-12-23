import type { Database } from "@auction/db";
import type { MarketingEventOutboxState } from "@auction/db/schema";
import type { MarketingEvent } from "@auction/types";

export type MarketingEventOutboxRow = {
  id: string;
  eventId: string;
  name: string;
  payload: MarketingEvent;
  state: MarketingEventOutboxState;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
};

export interface IMarketingEventOutboxRepository {
  /** @returns true when a new row was inserted, false on duplicate eventId or when disabled (noop). */
  append(event: MarketingEvent, tx?: Database): Promise<boolean>;
  claim(batchSize: number): Promise<MarketingEventOutboxRow[]>;
  ack(ids: string[]): Promise<void>;
  fail(id: string, error: string): Promise<void>;
  /** Inserts or updates a row to `skipped` (audit trail for consent-denied emits). */
  markSkipped(event: MarketingEvent, reason: string, tx?: Database): Promise<void>;
  /**
   * Marks every `pending` and `claimed` row built from the person's carried consent as `skipped`,
   * whatever the age of the consent behind it (skipping too many is the safe side of a
   * withdrawal). A `pending` row can no longer be claimed. A `claimed` row is the worker's
   * send in progress: marking it skipped is the stop request the worker honours before it
   * sends and when it writes its outcome (a skipped row is never put back to pending). Rows that
   * are `sent` or `failed` are not touched. Returns how many rows were skipped.
   */
  skipUnsentCarriedFor(subjectId: string, reason: string, tx?: Database): Promise<number>;
}
