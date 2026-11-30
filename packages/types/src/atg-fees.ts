/**
 * The charges ATG adds on top of the hammer price for auctions it hosts. ATG sets these, not LAX.
 * Every rate is a whole percentage (VAT of 20 is 20% of the charge it applies to). The worker
 * sends them to GAP and the public sale and lot panels print them; both read these constants.
 *
 * Confirmed by ATG Seller Support (Nov 2026): buyer's premium plus VAT on it, and a 3% internet
 * surcharge for timed auctions plus VAT on it. ATG has not given a live-auction surcharge yet.
 * The same rates are written out for people in docs/integrations/atg.md,
 * docs/runbooks/atg-manual-settlement.md and the LAX Bid terms (section 11).
 */
export const ATG_VAT_RATE_PERCENT = 20;

/** ATG's commission passed to the bidder, per auction type; null when ATG has not given one. */
export const ATG_INTERNET_SURCHARGE_PERCENT = {
  Timed: 3,
  Live: null,
} as const satisfies Record<"Timed" | "Live", number | null>;

/** Rates are held in basis points (hundredths of a percent) so the sums are exact integers. */
const BASIS_POINTS_PER_PERCENT = 100;

/** A rate as a fraction ("0.10" or "0.1") in basis points (1000); null if not a plain decimal. */
function rateToBasisPoints(rate: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(rate.trim());
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(4, "0"));
  return whole * 10_000 + fraction;
}

/** 1560 basis points as "15.6"; no trailing zeros. */
function basisPointsToPercentText(basisPoints: number): string {
  const percent = basisPoints / BASIS_POINTS_PER_PERCENT;
  return String(Number(percent.toFixed(2)));
}

/** What a winning bidder pays on top of the hammer on an ATG-run timed auction, as percentages. */
export type AtgBuyerCharges = {
  /** The sale's buyer's premium, before VAT ("10"); "0" when the sale charges none. */
  premiumPercent: string;
  /** ATG's internet surcharge, before VAT ("3"). */
  surchargePercent: string;
  /** Both charges with VAT on each, as a share of the hammer ("15.6"). */
  totalPercent: string;
  vatPercent: string;
};

/** Whether a premium rate is a plain fraction ("0.10", "0.125", "0") the sums can use. */
export function isAtgPremiumRate(value: unknown): value is string {
  return typeof value === "string" && rateToBasisPoints(value) !== null;
}

/**
 * The charges to print for an ATG-run timed sale, or null when the flat premium rate is missing
 * or not a plain decimal. Callers pass the rate only for a sale that has one flat rate. The total
 * is worked out in whole basis points, so 10% gives 15.6%, 25% gives 33.6% and 0% gives 3.6%.
 *
 * Only the Timed surcharge is used: the worker refuses to send a Live auction until ATG confirms
 * a live surcharge (`ATG_AUCTION_TYPE_AVAILABLE`), so no Live sale is on ATG to print charges for.
 */
export function atgBuyerCharges(premiumRate: string | null | undefined): AtgBuyerCharges | null {
  const premium = premiumRate ? rateToBasisPoints(premiumRate) : null;
  if (premium === null) return null;
  const surchargePercent = ATG_INTERNET_SURCHARGE_PERCENT.Timed;
  const subtotal = premium + surchargePercent * BASIS_POINTS_PER_PERCENT;
  const total = Math.round((subtotal * (100 + ATG_VAT_RATE_PERCENT)) / 100);
  return {
    premiumPercent: basisPointsToPercentText(premium),
    surchargePercent: String(surchargePercent),
    totalPercent: basisPointsToPercentText(total),
    vatPercent: String(ATG_VAT_RATE_PERCENT),
  };
}
