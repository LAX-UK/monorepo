/**
 * A saleroom session left open by mistake. While a session is live or paused the timed close
 * deliberately skips the sale's lots (the clerk's hammer closes them), so a session the clerk
 * forgot to close keeps every lot still open waiting on it, and nobody is told. This is the one
 * rule for when that has happened. Nothing here closes the session: staff are alerted and
 * prompted, and a person closes it.
 */

/** How long nothing may happen in the room before an unfinished sale looks forgotten. */
const HOUR_MS = 60 * 60 * 1000;
export const SALEROOM_SESSION_IDLE_MS = 2 * HOUR_MS;

export type SaleroomSessionOpenFacts = {
  status: "pending" | "live" | "paused" | "ended";
  /**
   * The last thing that happened in the room: its newest session event, else when the session
   * was started (or, failing that, created).
   */
  lastActivityAt: Date;
  /** The sale's planned end. */
  saleEndTime: Date;
  now: Date;
};

export type SaleroomSessionLeftOpen = {
  /** Whole hours since the last thing happened in the room (at least 2). */
  idleHours: number;
  /** The sale's planned end, which has passed. */
  saleEndTime: Date;
};

/**
 * True when the session is live or paused, the sale's planned end has passed, and nothing has
 * happened in the room for 2 hours or more. A session that is pending or ended is never left
 * open, and a sale still before its planned end may simply be running slowly.
 */
export function isSaleroomSessionLeftOpen(facts: SaleroomSessionOpenFacts): boolean {
  return saleroomSessionLeftOpen(facts) !== null;
}

/** The facts the alert and the banner state, or null when the session is not left open. */
export function saleroomSessionLeftOpen(
  facts: SaleroomSessionOpenFacts,
): SaleroomSessionLeftOpen | null {
  if (facts.status !== "live" && facts.status !== "paused") return null;
  const now = facts.now.getTime();
  if (facts.saleEndTime.getTime() > now) return null;
  const idleMs = now - facts.lastActivityAt.getTime();
  if (idleMs < SALEROOM_SESSION_IDLE_MS) return null;
  return { idleHours: Math.floor(idleMs / HOUR_MS), saleEndTime: facts.saleEndTime };
}

/** The day an alert for a session belongs to, UTC: a session is alerted once per such day. */
export function saleroomSessionAlertDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** The aggregate and event a left-open alert is recorded as, so every reader names them alike. */
export const SALEROOM_SESSION_LEFT_OPEN_EVENT = "saleroom.session_left_open";
/** What staff are told about one session left open: ids, times and the alert day only. */
export type SaleroomSessionLeftOpenPayload = {
  saleId: string;
  saleTitle: string;
  status: "live" | "paused";
  idleHours: number;
  saleEndTime: string;
  /** The UTC day the sweep raised it for (`saleroomSessionAlertDay`): what makes it once a day. */
  alertDay: string;
};

export const SALEROOM_SESSION_AGGREGATE = "saleroom_session";
