/**
 * The one reading of a "YYYY-MM-DD" range filter on the clients list: calendar days in UTC.
 * The list's query mapper, the export mapper and the LAX Auctions summary all call these, so a
 * count and the list its link opens can never read a date two ways.
 */

/** The first instant of the UTC day `iso` ("2027-07-12"). */
export function isoDateStart(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** The first instant of the UTC day after `iso`: the exclusive end of a "to" date. */
export function isoDateEndExclusive(iso: string): Date {
  const d = isoDateStart(iso);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}
