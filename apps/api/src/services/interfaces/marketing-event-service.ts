import type { Database } from "@auction/db";
import type { MarketingEvent } from "@auction/types";

export interface IMarketingEventService {
  /**
   * Append to outbox inside an open DB transaction; call {@link enqueue} after commit. Returns true
   * when a new pending row was inserted, false when none was (the event id already exists, or the
   * gate denied the event and it was recorded as skipped).
   */
  stage(event: MarketingEvent, tx: Database): Promise<boolean>;
  /** Append to outbox and enqueue immediately (no domain transaction). */
  emit(event: MarketingEvent): Promise<void>;
  /** Enqueue a previously staged event after the transaction commits. */
  enqueue(event: MarketingEvent): Promise<void>;
}
