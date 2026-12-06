/** A session still writing to the outbox when the relay gave up waiting for it. */
export type IdentityOutboxRelayBlocker = {
  virtualTransaction: string;
  pid: number | null;
  /** How long its transaction has been open, when the database shows it to the worker. */
  openForMs: number | null;
};

export type IdentityOutboxRelayResult = {
  relayed: number;
  cursor: number;
  /** Set when the batch was left for the next run because these writers were still open. */
  blockedBy?: readonly IdentityOutboxRelayBlocker[];
};

/** One Identity outbox row as it was copied into the domain event log. */
export type RelayedIdentityEvent = {
  eventType: string;
  aggregateId: string;
  payload: unknown;
};

/**
 * Called with the batch while the relay's transaction is still open, before its cursor moves. If
 * it throws, the batch is rolled back and relayed again, so whatever it does must be safe to
 * repeat (the export job is keyed by the export id).
 */
export type IdentityOutboxRelayObserver = (
  events: readonly RelayedIdentityEvent[],
) => Promise<void>;

export type IIdentityOutboxRelayRepository = {
  relayBatch(observer?: IdentityOutboxRelayObserver): Promise<IdentityOutboxRelayResult>;
  /**
   * Since when rows have been waiting without the cursor moving, or null when the relay is
   * caught up. A backlog the relay is working through is not a stall, however old its rows are.
   */
  stalledSince(): Promise<Date | null>;
};
