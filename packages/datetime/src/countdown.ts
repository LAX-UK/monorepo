/**
 * The countdown wording primitives, in one place: pure functions of the milliseconds left.
 * `@auction/domain` re-exports them (its public API is unchanged) and the UI kit's `Countdown`
 * imports them, so a time left reads the same on every surface.
 */

/**
 * The time left in whole seconds, rounded up, so a clock reads "1s" until the true close and
 * reaches zero exactly then, and every surface shows the same second. Zero when there is none.
 */
export function wholeSecondsLeft(msLeft: number): number {
  return Number.isFinite(msLeft) && msLeft > 0 ? Math.ceil(msLeft / 1000) : 0;
}

export type CountdownSegments = {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
};

/** Split remaining milliseconds into day/hour/minute/second segments (whole seconds, rounded up). */
export function parseCountdownSegments(msRemaining: number): CountdownSegments {
  const totalSec = wholeSecondsLeft(msRemaining);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds };
}

/**
 * Two units at most: `2d 3h`, `1h 12m`, `4m 12s`, `45s`. Shorter than the clock face, so it reads
 * at a glance beside a price.
 */
export function formatCountdownShort(ms: number): string {
  const { days, hours, minutes, seconds } = parseCountdownSegments(ms);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** Time left in words for screen readers, to the minute: "1 hour, 12 minutes". */
export function formatCountdownSpoken(ms: number): string {
  const { days, hours, minutes } = parseCountdownSegments(ms);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days === 1 ? "" : "s"}`);
  if (hours > 0) parts.push(`${hours} hour${hours === 1 ? "" : "s"}`);
  if (minutes > 0 || parts.length === 0) {
    parts.push(`${minutes} minute${minutes === 1 ? "" : "s"}`);
  }
  return parts.join(", ");
}
