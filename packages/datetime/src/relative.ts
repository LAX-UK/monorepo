/**
 * How long ago something happened, for activity lines ("Last active 5 minutes ago", "Bid placed
 * 3 hours ago"). Relative words are used only while they stay accurate, within the last 24 hours;
 * after that the line shows the day ("29 Oct", "29 Oct 2025" in another year), so nothing ever
 * reads "23 days ago". A moment that is clearly still to come shows its day too, never "… ago"
 * (CSW-101).
 *
 * Not the same as date-fns' `formatRelative` ("last Friday at 7:26 p.m."): import this one from
 * `@auction/datetime`.
 */
import { formatDayMonth } from "./date-style.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How far ahead of `now` a moment may be and still read "just now". Server timestamps are compared
 * with the browser's clock, which can lag by a few seconds; a bid placed a moment ago must not
 * read as today's date.
 */
const CLOCK_SKEW_TOLERANCE = MINUTE;

function count(n: number, unit: "minute" | "hour"): string {
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

export type RelativeParts = {
  text: string;
  /** True for the relative words ("5 minutes ago"); false for the day ("29 Oct"). */
  relative: boolean;
};

/**
 * `formatRelative`, saying which form it gave, for call sites that phrase around each
 * ("Last active 5 minutes ago" but "Last active on 29 Oct").
 */
export function formatRelativeParts(then: Date, zone: string, now: Date): RelativeParts {
  const elapsed = now.getTime() - then.getTime();
  // An invalid Date throws like the other formatters do; it never prints "NaN hours ago".
  if (Number.isNaN(elapsed)) throw new RangeError("Invalid time value");
  if (elapsed <= -CLOCK_SKEW_TOLERANCE || elapsed >= DAY) {
    return { text: formatDayMonth(then, zone, now), relative: false };
  }
  if (elapsed < MINUTE) return { text: "just now", relative: true };
  if (elapsed < HOUR)
    return { text: count(Math.floor(elapsed / MINUTE), "minute"), relative: true };
  return { text: count(Math.floor(elapsed / HOUR), "hour"), relative: true };
}

/**
 * "just now", "1 minute ago", "5 minutes ago", "1 hour ago", "23 hours ago", then the day in `zone`:
 * "29 Oct" this year, "29 Oct 2025" otherwise. Up to a minute in the future (clock skew) reads
 * "just now"; further ahead it is the day. Arguments follow `formatDayMonth(date, zone, now)`.
 *
 * "just now" is lower case for use inside a sentence ("Last active just now"); a call site that
 * shows it alone (a table cell) capitalises it.
 */
export function formatRelative(then: Date, zone: string, now: Date): string {
  return formatRelativeParts(then, zone, now).text;
}
