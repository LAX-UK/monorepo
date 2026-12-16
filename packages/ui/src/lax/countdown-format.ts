import { LONDON_TIME_ZONE, formatWhen } from "@auction/datetime";

/* Plain module (no "use client") so server code can import the countdown rules. */

/** Beyond this a moment is told as a date, not counted down. */
export const COUNTDOWN_DATE_BEYOND_MS = 7 * 24 * 60 * 60 * 1000;
/** Within this the clock shows seconds. */
export const COUNTDOWN_SECONDS_WITHIN_MS = 60 * 60 * 1000;

/** Whole seconds left, rounded up, so the clock reads "1s" until the true end. */
export function wholeSeconds(msLeft: number): number {
  return msLeft > 0 ? Math.ceil(msLeft / 1000) : 0;
}

/**
 * The time rule in one place: beyond a week the date ("Fri 27 Nov, 20:19 GMT", from
 * `formatWhen`), then "2d 5h", "5h 12m", and minutes with seconds only in the final hour
 * ("42m 10s"). Apps with their own wording pass `format` to `Countdown` instead.
 */
export function formatCountdown(
  msLeft: number,
  end: Date,
  now: Date,
  zone: string = LONDON_TIME_ZONE,
): string {
  if (msLeft > COUNTDOWN_DATE_BEYOND_MS) return formatWhen(end, zone, now);
  const total = wholeSeconds(msLeft);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Milliseconds until the text next changes, or `null` once the end has passed. */
export function countdownNextChangeMs(msLeft: number): number | null {
  if (msLeft <= 0) return null;
  // The date turns into a countdown when a week is left.
  if (msLeft > COUNTDOWN_DATE_BEYOND_MS) return msLeft - COUNTDOWN_DATE_BEYOND_MS + 1;
  // Seconds run in the final hour; the second changes as the rounded-up count drops.
  if (msLeft <= COUNTDOWN_SECONDS_WITHIN_MS) return (msLeft % 1000 || 1000) + 1;
  // Otherwise the text changes when the minute count does, one second before a whole minute.
  const minute = Math.floor(wholeSeconds(msLeft) / 60);
  return msLeft - (minute * 60 - 1) * 1000 + 1;
}
