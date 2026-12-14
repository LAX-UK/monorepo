import {
  dayKey,
  formatDayMonth,
  formatTimeWithZone,
  formatWeekday,
  toDate,
} from "@auction/datetime";

/** "Tue 10 Nov": a day a bidder plans around, in the sale's own zone. */
export function formatLotDay(iso: string, now: Date, zone: string): string {
  const date = toDate(iso);
  if (!date) return "";
  return `${formatWeekday(date, zone)} ${formatDayMonth(date, zone, now)}`;
}

/** "Tue 10 Nov, 18:00 GMT", or "today, 21:06 GMT" when the moment falls on the sale's today. */
export function formatLotMoment(iso: string, now: Date, zone: string): string {
  const date = toDate(iso);
  if (!date) return "";
  const time = formatTimeWithZone(date, zone);
  if (dayKey(date, zone) === dayKey(now, zone)) return `today, ${time}`;
  return `${formatLotDay(iso, now, zone)}, ${time}`;
}

/** "21:06 GMT". */
export function formatLotClock(iso: string, zone: string): string {
  const date = toDate(iso);
  return date ? formatTimeWithZone(date, zone) : "";
}

/** The sale day of an in-room lot as the lot page words it: "Today" on the day, else "Sat 12 Dec". */
export function formatInRoomDay(iso: string, now: Date, zone: string): string {
  const date = toDate(iso);
  if (!date) return "";
  return dayKey(date, zone) === dayKey(now, zone) ? "Today" : formatLotDay(iso, now, zone);
}
