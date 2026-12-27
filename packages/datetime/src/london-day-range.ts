import { LONDON_TIME_ZONE } from "./constants.js";
import { addCalendarKeyDays } from "./day-key.js";
import { wallClockToInstant } from "./wall-clock.js";

/**
 * The one reading of a "YYYY-MM-DD" range filter on the clients list: a Europe/London calendar day
 * (00:00 to 24:00 London time, so 23 or 25 hours long on the two clock-change days). The list's
 * query mapper, both export mappers and the LAX Auctions summary all call these, so a count and
 * the list its link opens can never read a date two ways. A date that is not a real day reads as
 * an Invalid Date, as `new Date("garbage")` does.
 */

function londonMidnight(iso: string): Date {
  const result = wallClockToInstant(iso, "00:00", LONDON_TIME_ZONE);
  return result.ok ? result.instant : new Date(Number.NaN);
}

/** The first instant of the London day `iso` ("2027-07-12" is 2027-07-11T23:00Z in summer). */
export function londonDayStart(iso: string): Date {
  return londonMidnight(iso);
}

/** The first instant of the London day after `iso`: the exclusive end of a "to" date. */
export function londonDayEndExclusive(iso: string): Date {
  const start = londonMidnight(iso);
  return Number.isNaN(start.getTime()) ? start : londonMidnight(addCalendarKeyDays(iso.trim(), 1));
}
