import {
  PLATFORM_DEFAULT_BID_CEILING_MINOR,
  TECHNICAL_MAXIMUM_BID_CEILING,
  TECHNICAL_MAXIMUM_BID_CEILING_MINOR,
} from "./bid-amount-rules.js";
import { minorUnitsToMoneyString, parseMoneyToMinorUnits } from "./money-compare.js";

/**
 * Rules for staff changing a bid ceiling (docs/design/bid-limits.md, "Configuration"). Pure: every
 * amount is a money string in pounds, compared in pence as whole numbers. GBP only.
 *
 * A sale or lot ceiling is an override that can only raise the ceiling it replaces. The platform
 * default is the one level that can also go down, so a ceiling cannot be lowered by an override.
 */

/** Where a ceiling is kept. */
export type BidCeilingLevel = "lot" | "sale" | "platform";

/** A reason for a change is 3 to 500 characters, the same bounds as a staff role change. */
export const BID_CEILING_REASON_MIN = 3;
export const BID_CEILING_REASON_MAX = 500;

export type BidCeilingRefusalCode =
  | "ceiling_below_current"
  | "ceiling_above_maximum"
  | "ceiling_below_lot_prices";

/** The amounts a refusal names; each code fills the ones it needs. */
export type BidCeilingRefusalDetails = {
  /** `ceiling_below_current`: the ceiling in force now. */
  current?: string;
  /** `ceiling_above_maximum`: the technical maximum. */
  maximum?: string;
  /** `ceiling_below_lot_prices`: the least the ceiling can be, and which price sets it. */
  required?: string;
  requiredFor?: BidCeilingPriceKind;
};

export type BidCeilingPriceKind =
  | "starting_price"
  | "reserve"
  | "buy_now_price"
  | "high_estimate"
  | "current_price"
  | "standing_maximum";

export type BidCeilingRefusal = {
  code: BidCeilingRefusalCode;
  details: BidCeilingRefusalDetails;
};

/** The prices on a lot a ceiling must leave room for. Missing prices are left out. */
export type LotCeilingPrices = {
  startingPrice?: string | null | undefined;
  reservePrice?: string | null | undefined;
  buyNowPrice?: string | null | undefined;
  estimateHigh?: string | null | undefined;
};

export type BidCeilingChangeInput = {
  level: BidCeilingLevel;
  /** The new override; `null` clears it. The platform default cannot be cleared. */
  proposed: string | null;
  /** The override stored now; `null` when none is set. For the platform: the stored default. */
  currentOverride: string | null;
  /**
   * The ceiling the override replaces when none is set: for a lot the larger of the platform
   * default and the sale's override, for a sale the platform default. Not used for the platform.
   */
  inheritedCeiling: string;
  /** A lot's own prices; checked for a lot only. */
  lotPrices?: LotCeilingPrices;
  /**
   * For clearing an override: the most that is at stake (current price or a standing maximum)
   * on the lots the change reaches. The change is refused when it is above `inheritedCeiling`.
   */
  highestAtStake?: { amount: string; kind: BidCeilingPriceKind } | null;
};

export type BidCeilingChangeDecision =
  | { ok: true; changed: false; value: string | null }
  | { ok: true; changed: true; value: string | null }
  | { ok: false; refusal: BidCeilingRefusal };

const positive = (amount: string | null | undefined): amount is string =>
  amount != null && amount.trim() !== "" && parseMoneyToMinorUnits(amount) > 0n;

/** The lot's own prices as the largest one and what it is, or `null` when it has none. */
export function highestLotPrice(
  prices: LotCeilingPrices,
): { amount: string; kind: BidCeilingPriceKind } | null {
  const candidates: [string | null | undefined, BidCeilingPriceKind][] = [
    [prices.startingPrice, "starting_price"],
    [prices.reservePrice, "reserve"],
    [prices.buyNowPrice, "buy_now_price"],
    [prices.estimateHigh, "high_estimate"],
  ];
  let best: { minor: bigint; kind: BidCeilingPriceKind } | null = null;
  for (const [amount, kind] of candidates) {
    if (!positive(amount)) continue;
    const minor = parseMoneyToMinorUnits(amount);
    if (best === null || minor > best.minor) best = { minor, kind };
  }
  return best ? { amount: minorUnitsToMoneyString(best.minor), kind: best.kind } : null;
}

/**
 * Decides one change. The order of the checks is the order staff meet them: the technical
 * maximum, then the raise-only rule, then the lot's own prices, then what clearing would strand.
 */
export function decideBidCeilingChange(input: BidCeilingChangeInput): BidCeilingChangeDecision {
  const { level, proposed, currentOverride, inheritedCeiling } = input;
  const inherited = parseMoneyToMinorUnits(inheritedCeiling);

  if (proposed === null) {
    // The platform default always has a value. Anything else may go back to "not set".
    if (level === "platform") {
      return refused("ceiling_below_current", currentOverride ? { current: currentOverride } : {});
    }
    if (!positive(currentOverride)) return { ok: true, changed: false, value: null };
    const stake = input.highestAtStake;
    if (stake && parseMoneyToMinorUnits(stake.amount) > inherited) {
      return refused("ceiling_below_current", {
        current: minorUnitsToMoneyString(inherited),
        required: stake.amount,
        requiredFor: stake.kind,
      });
    }
    return { ok: true, changed: true, value: null };
  }

  const next = parseMoneyToMinorUnits(proposed);
  if (next <= 0n) {
    return refused("ceiling_below_current", {
      current: currentOverride ?? minorUnitsToMoneyString(inherited),
    });
  }
  if (next > TECHNICAL_MAXIMUM_BID_CEILING_MINOR) {
    return refused("ceiling_above_maximum", { maximum: TECHNICAL_MAXIMUM_BID_CEILING });
  }

  if (level !== "platform") {
    // An override replaces the one set now, or the level above when none is set, and only raises it.
    const replaced = positive(currentOverride)
      ? parseMoneyToMinorUnits(currentOverride)
      : inherited;
    if (next < replaced) {
      return refused("ceiling_below_current", { current: minorUnitsToMoneyString(replaced) });
    }
  }

  if (level === "lot" && input.lotPrices) {
    const highest = highestLotPrice(input.lotPrices);
    if (highest && next < parseMoneyToMinorUnits(highest.amount)) {
      return refused("ceiling_below_lot_prices", {
        required: highest.amount,
        requiredFor: highest.kind,
      });
    }
  }

  const stored = positive(currentOverride) ? parseMoneyToMinorUnits(currentOverride) : null;
  // Setting a lot or sale override equal to what it already inherits changes nothing that bids see,
  // but it is still a deliberate record, so only an identical stored value counts as unchanged.
  if (stored !== null && stored === next) {
    return { ok: true, changed: false, value: minorUnitsToMoneyString(next) };
  }
  return { ok: true, changed: true, value: minorUnitsToMoneyString(next) };
}

function refused(
  code: BidCeilingRefusalCode,
  details: BidCeilingRefusalDetails,
): { ok: false; refusal: BidCeilingRefusal } {
  return { ok: false, refusal: { code, details } };
}

/** `£100,000,000`, with pence only when there are some. */
export function formatCeilingMoney(amount: string): string {
  const minor = parseMoneyToMinorUnits(amount);
  const whole = (minor / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const pence = minor % 100n;
  return pence === 0n ? `£${whole}` : `£${whole}.${pence.toString().padStart(2, "0")}`;
}

const PRICE_WORDS: Record<BidCeilingPriceKind, string> = {
  starting_price: "starting price",
  reserve: "reserve",
  buy_now_price: "buy-now price",
  high_estimate: "high estimate",
  current_price: "current price",
  standing_maximum: "highest standing maximum",
};

/** What staff read for one refusal. The words are the design's ("UX copy › Staff settings"). */
export function bidCeilingRefusalMessage(refusal: BidCeilingRefusal): string {
  const { code, details } = refusal;
  switch (code) {
    case "ceiling_above_maximum":
      return `The ceiling can be at most ${formatCeilingMoney(details.maximum ?? TECHNICAL_MAXIMUM_BID_CEILING)}.`;
    case "ceiling_below_lot_prices":
      return `The ceiling must be at least the lot's ${PRICE_WORDS[details.requiredFor ?? "high_estimate"]} (${formatCeilingMoney(details.required ?? "0")}).`;
    default:
      return details.required
        ? `The ceiling can only go up. It is ${formatCeilingMoney(details.current ?? "0")} now, and the lot's ${PRICE_WORDS[details.requiredFor ?? "current_price"]} is ${formatCeilingMoney(details.required)}.`
        : `The ceiling can only go up. It is ${formatCeilingMoney(details.current ?? minorUnitsToMoneyString(PLATFORM_DEFAULT_BID_CEILING_MINOR))} now.`;
  }
}

/** Why a price on a lot or sale form is refused: it is above the ceiling, and who can raise it. */
export function priceAboveCeilingMessage(input: {
  label: string;
  ceiling: string;
  level: "lot" | "sale" | "platform";
}): string {
  return `${input.label} is over the bid ceiling of ${formatCeilingMoney(input.ceiling)}. A sales manager can raise the ceiling in the ${input.level === "sale" ? "sale's" : "lot's"} bidding settings.`;
}
