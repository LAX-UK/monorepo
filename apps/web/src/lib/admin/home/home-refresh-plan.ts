import type { HomeBlockId } from "./home-registry";

/**
 * How often each block of Home asks its source again while the tab is visible (H25). Every piece
 * has one timer; nothing refreshes while the tab is hidden, and coming back to the tab refreshes
 * whatever has gone unrefreshed for a moment.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** The live strip and the work blocks: every minute. The KPIs and the charts: every five. */
export const HOME_REFRESH_EVERY_MS: Readonly<Record<HomeBlockId, number>> = {
  liveStrip: MINUTE,
  kpiBand: 5 * MINUTE,
  chartsRow: 5 * MINUTE,
  needsYou: MINUTE,
  assigned: MINUTE,
  today: MINUTE,
  sales: MINUTE,
};

/** How often a piece looks at the clock: fine enough for the cadences, cheap enough to ignore. */
export const HOME_REFRESH_TICK_MS = 15 * SECOND;

/**
 * Figures younger than this are fresh, so coming back to the tab (or a window focus that follows
 * a tab switch) does not ask again; it also stops two quick focus events from making two reads.
 */
export const HOME_FOCUS_MIN_GAP_MS = 15 * SECOND;

/** Figures older than a minute say when they were taken ("· updated 14:30"). */
export const HOME_STALE_AFTER_MS = MINUTE;

/** Whether a piece last refreshed at `lastAt` is due on a timer tick at `now`. */
export function refreshDueOnTick(everyMs: number, lastAt: number, now: number): boolean {
  return now - lastAt >= everyMs;
}

/** Whether a piece last refreshed at `lastAt` should refresh because the tab came back. */
export function refreshDueOnFocus(lastAt: number, now: number): boolean {
  return now - lastAt >= HOME_FOCUS_MIN_GAP_MS;
}
