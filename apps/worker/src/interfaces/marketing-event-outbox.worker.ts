import type { MarketingEvent, PublishOutcome } from "@auction/types";

export const MARKETING_OUTBOX_MAX_ATTEMPTS = 10;

export type MarketingFailureOutcome = {
  nextAttempts: number;
  attemptsExceeded: boolean;
  shouldRetry: boolean;
};

/** Worker-side marketing outbox claim and publish-outcome persistence. */
export interface IMarketingEventOutboxWorker {
  claimSingle(eventId: string): Promise<boolean>;
  /** Whether the row is still claimed: a withdrawal turns it into `skipped` while it is claimed. */
  isClaimed(eventId: string): Promise<boolean>;
  claimStuckBatch(batchSize: number): Promise<MarketingEvent[]>;
  /**
   * Returns null for a sent or skipped event, and for a failure on a row that is no longer
   * claimed (skipped by a withdrawal): nothing is retried then.
   */
  applyPublishOutcome(
    event: MarketingEvent,
    outcome: PublishOutcome,
  ): Promise<MarketingFailureOutcome | null>;
  purgeStaleTerminal(staleBefore: Date): Promise<number>;
}
