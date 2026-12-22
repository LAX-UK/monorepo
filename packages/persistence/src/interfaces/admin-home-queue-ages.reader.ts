/**
 * How long the work in a queue has waited, for the Bid admin home. One batched read: a handful of
 * aggregates, no rows. The counts themselves come from the menu badges' counters, never from here.
 */

/** The queues whose source records when an item started waiting, or a legal or agreed due time. */
export const HOME_QUEUE_AGE_KEYS = [
  "manual_review",
  "telephone_bookings",
  "condition_reports",
  "submissions",
  "failed_payouts",
  "disputes",
] as const;
export type HomeQueueAgeKey = (typeof HOME_QUEUE_AGE_KEYS)[number];

export type HomeQueueAge = {
  /** When the oldest item in the queue started waiting. */
  oldestAt: Date | null;
  /** The next legal or agreed due time among items that have one, past ones included. */
  dueAt: Date | null;
  /** Items already past their legal or agreed due time at `now`. */
  pastDeadline: number;
};

export type HomeQueueAges = Partial<Record<HomeQueueAgeKey, HomeQueueAge>>;

export interface IAdminHomeQueueAgesReader {
  readQueueAges(now: Date): Promise<HomeQueueAges>;
}
