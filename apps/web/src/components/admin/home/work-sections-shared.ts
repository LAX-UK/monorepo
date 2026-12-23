import { LONDON_TIME_ZONE, dayOffset, formatWeekday } from "@auction/datetime";
import { formatStaffDate, formatStaffTime } from "@auction/staff-ui";

/**
 * Words the work sections of the Bid admin home share. Everything here is a pure function of the
 * data and the clock, so the blocks, the kit sheet and the tests all word things the same way.
 */

const MINUTES_IN_HOUR = 60;
const MINUTES_IN_DAY = 24 * MINUTES_IN_HOUR;

/** "oldest 6 days", "oldest 3 hours", "oldest 12 minutes": how long the oldest item has waited. */
export function formatOldest(minutes: number | undefined): string | undefined {
  if (minutes === undefined) return undefined;
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes >= MINUTES_IN_DAY)
    return `oldest ${plural(Math.floor(minutes / MINUTES_IN_DAY), "day")}`;
  if (minutes >= MINUTES_IN_HOUR) {
    return `oldest ${plural(Math.floor(minutes / MINUTES_IN_HOUR), "hour")}`;
  }
  return `oldest ${plural(Math.max(1, minutes), "minute")}`;
}

/** "Thu 24 Dec, 10:00 GMT": a date and a London time with its zone. */
export function formatDateAndTime(iso: string, now: Date): string {
  return `${formatStaffDate(iso, now)}, ${formatStaffTime(iso, { zoneLabel: true })}`;
}

/** "In 3 days", "Tomorrow", "Today" for a number of whole days away. */
export function formatDaysAway(days: number): string {
  if (days <= 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

/** "Overdue since Sat", "Overdue since 09:00" (earlier today), "Due today, 17:00", "Due tomorrow", "Due Thu 24 Dec": when a task is due. */
export function formatDue(dueAt: string | null, now: Date, overdue: boolean): string {
  if (!dueAt) return "No due date";
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return "No due date";
  if (overdue) {
    const daysAgo = -dayOffset(due, now, LONDON_TIME_ZONE);
    // Earlier today: the time says more than the weekday, which is today's own.
    if (daysAgo <= 0) return `Overdue since ${formatStaffTime(due)}`;
    return daysAgo <= 6
      ? `Overdue since ${formatWeekday(due, LONDON_TIME_ZONE)}`
      : `Overdue since ${formatStaffDate(due, now)}`;
  }
  const days = dayOffset(due, now, LONDON_TIME_ZONE);
  if (days <= 0) return `Due today, ${formatStaffTime(due)}`;
  if (days === 1) return "Due tomorrow";
  return `Due ${formatStaffDate(due, now)}`;
}
