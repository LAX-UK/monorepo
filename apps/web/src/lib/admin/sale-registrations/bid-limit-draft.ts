import type { ParsedPence } from "@auction/ui/lib/money-parse";

/** The largest limit the API stores, in pounds. */
export const MAX_BID_LIMIT_POUNDS = 1e12;

export const BID_LIMIT_MESSAGES = {
  missing: "Enter a bid limit in pounds",
  notWholePounds: "Enter whole pounds, for example 50,000",
  notPositive: "Enter an amount above £0",
  tooLarge: "Enter £1,000,000,000,000 or less",
} as const;

export type BidLimitDraft =
  /** Whole pounds, or `null` to remove the limit the registration holds. */
  { ok: true; bidLimit: number | null } | { ok: false; error: string };

/**
 * Reads the amount staff typed for a registration's bid limit. An empty field removes a limit that
 * is set; where there is none to remove, an amount is required.
 */
export function readBidLimitDraft(
  typed: ParsedPence,
  { hasLimit }: { hasLimit: boolean },
): BidLimitDraft {
  if (!typed.ok) {
    if (typed.reason !== "empty") return { ok: false, error: BID_LIMIT_MESSAGES.notWholePounds };
    return hasLimit
      ? { ok: true, bidLimit: null }
      : { ok: false, error: BID_LIMIT_MESSAGES.missing };
  }
  if (typed.pence % 100 !== 0) return { ok: false, error: BID_LIMIT_MESSAGES.notWholePounds };
  const pounds = typed.pence / 100;
  if (pounds <= 0) return { ok: false, error: BID_LIMIT_MESSAGES.notPositive };
  if (pounds > MAX_BID_LIMIT_POUNDS) return { ok: false, error: BID_LIMIT_MESSAGES.tooLarge };
  return { ok: true, bidLimit: pounds };
}
