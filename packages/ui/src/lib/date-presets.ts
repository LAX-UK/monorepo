import {
  LONDON_TIME_ZONE,
  formatDate,
  formatDayMonth,
  formatWeekday,
  formatWhen,
} from "@auction/datetime";

/**
 * The one LAX date style, in London time, as presets over `@auction/datetime`. Nothing here
 * formats a date itself: each preset fixes the zone so a product's helper can delegate to it.
 */

/** "Thu 12 Nov, 04:49 GMT": the full moment. The year shows only when it is not `now`'s. */
export function formatLaxWhen(date: Date, now: Date = new Date()): string {
  return formatWhen(date, LONDON_TIME_ZONE, now);
}

/** "Thu 12 Nov": the weekday and day. The year shows only when it is not `now`'s. */
export function formatLaxDay(date: Date, now: Date = new Date()): string {
  return `${formatWeekday(date, LONDON_TIME_ZONE)} ${formatDayMonth(date, LONDON_TIME_ZONE, now)}`;
}

/** "Thu 12 Nov 2026": the weekday and day with the year always shown, for dates read years later. */
export function formatLaxDayWithYear(date: Date): string {
  return `${formatWeekday(date, LONDON_TIME_ZONE)} ${formatDate(date, LONDON_TIME_ZONE)}`;
}
