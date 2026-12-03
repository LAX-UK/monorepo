import { lotSoldForWithPremium } from "@/lib/lot-card/lot-card-line";
import { type LotOutcomeSource, lotWasSold } from "@/lib/lot/lot-outcome";
import { lotChargeCurrency } from "@/lib/money/currency";
import type { Lot } from "@auction/types";
import type { LotQuickLookPriceFacts } from "./types";

type PriceFactsSource = Pick<
  Lot,
  "status" | "startingPrice" | "currentPrice" | "marketingDetails" | "buyerPremiumRate"
> &
  Partial<Pick<Lot, "checkoutPricing">> &
  LotOutcomeSource;

/**
 * The raw figures of a lot the quick look has whole (a catalogue lot or the lot's own read). A
 * sold lot carries the buyer's price with premium, from the same source as the card, so the quick
 * look leads with "Sold for" that figure as the card and lot page do.
 */
export function lotQuickLookPriceFacts(
  lot: PriceFactsSource,
  nextBid: string | null,
): LotQuickLookPriceFacts {
  const estimate = lot.marketingDetails?.estimate;
  const soldFor =
    lot.status === "ended" && lotWasSold(lot) ? lotSoldForWithPremium(lot, null) : null;
  return {
    starting: lot.startingPrice,
    current: lot.currentPrice,
    estimate: estimate?.low && estimate.high ? { low: estimate.low, high: estimate.high } : null,
    // Neither source carries a count; the lot page's bid history has it.
    bidCount: null,
    nextBid,
    chargeCurrency: lotChargeCurrency(lot),
    ...(estimate?.currency ? { estimateCurrency: estimate.currency } : {}),
    ...(soldFor ? { soldForWithPremium: soldFor } : {}),
  };
}
