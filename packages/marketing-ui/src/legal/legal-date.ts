import { formatDate } from "@auction/datetime";

const ISO_CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * "12 Aug 2026": the date a legal document was last changed, in the house date style. The
 * document is dated by a calendar day (YYYY-MM-DD), not a moment, so it is read in UTC and shows
 * the same day in every zone.
 */
export function formatLegalDate(isoDate: string): string {
  if (!ISO_CALENDAR_DATE.test(isoDate)) {
    throw new RangeError(`A legal document is dated YYYY-MM-DD, not "${isoDate}".`);
  }
  return formatDate(new Date(`${isoDate}T00:00:00Z`), "UTC");
}
