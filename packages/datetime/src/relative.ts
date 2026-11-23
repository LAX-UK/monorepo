/**
 * How long ago something happened, for activity lines ("Last active 5 minutes ago", "Bid placed
 * 3 hours ago"). Relative words only while they stay accurate: within the last 24 hours. After that,
 * and for anything in the future, the line shows the day ("29 Oct", "29 Oct 2025" in another year),
 * so a page left open never says "23 days ago" about something that's still to come (CSW-101).
 */
import { formatDayMonth } from "./date-style.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function count(n: number, unit: "minute" | "hour"): string {
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/**
 * "just now", "1 minute ago", "5 minutes ago", "1 hour ago", "23 hours ago", then the day in `zone`:
 * "29 Oct" this year, "29 Oct 2025" otherwise. A moment after `now` is never relative.
 */
export function formatRelative(then: Date, now: Date, zone: string): string {
  const elapsed = now.getTime() - then.getTime();
  if (elapsed < 0 || elapsed >= DAY) return formatDayMonth(then, zone, now);
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return count(Math.floor(elapsed / MINUTE), "minute");
  return count(Math.floor(elapsed / HOUR), "hour");
}
