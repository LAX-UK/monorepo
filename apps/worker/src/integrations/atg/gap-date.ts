const MS_DATE = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;

/**
 * Parses GAP dates. Responses use the WCF form `/Date(1700000000000-0000)/` (epoch ms is
 * already UTC; the offset suffix is informational), but some fields arrive as ISO 8601.
 */
export function parseGapDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  const ms = MS_DATE.exec(trimmed);
  const date = ms ? new Date(Number(ms[1])) : new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** GAP accepts ISO 8601 UTC on input. */
export function toGapDate(date: Date): string {
  return date.toISOString();
}

const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const EARLIEST_AUCTION_DATE_MS = Date.UTC(1970, 0, 1);

/**
 * Parses an auction date ATG reports, strictly. Null for an empty value, an ISO value without a
 * zone (it would be read in the worker's own zone) and anything before 1970, which covers the
 * .NET "no date" value (year 1). Only the WCF form and ISO with `Z` or an offset are accepted.
 */
export function parseGapAuctionDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!MS_DATE.test(trimmed) && !HAS_OFFSET.test(trimmed)) return null;
  const date = parseGapDate(trimmed);
  return date && date.getTime() >= EARLIEST_AUCTION_DATE_MS ? date : null;
}
