const LONDON = "Europe/London";

/**
 * "Thu 12 Nov, 04:49 GMT": the one moment style shown to people, in London time. The year
 * follows only when it is not `now`'s year.
 */
export function formatAtgMoment(date: Date, now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LONDON,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const yearOf = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: LONDON, year: "numeric" }).format(d);
  const year = yearOf(date) === yearOf(now) ? "" : ` ${part("year")}`;
  return `${part("weekday")} ${part("day")} ${part("month")}${year}, ${part("hour")}:${part("minute")} ${part("timeZoneName")}`;
}

/** "Sun 29 Nov": the day of a moment in the same style, for short pills. */
export function formatAtgDay(date: Date, now: Date): string {
  return formatAtgMoment(date, now).split(",")[0] ?? "";
}
