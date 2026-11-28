import { type AtgLotFacts, type AtgLotResult, atgLotResult } from "@/lib/catalog/atg-lot-result";
import { type AtgLineCopy, atgLineCopy } from "@/lib/catalog/atg-public-copy";
import { formatWholeMoney, resolveLotCurrency } from "@/lib/format-currency";
import type { Lot } from "@auction/types";

/** What reads a lot's ATG tags, and the currency it is charged in. */
type AtgLineLot = AtgLotFacts & Partial<Pick<Lot, "marketingDetails">>;

/** The hammer as a card prints it ("£9,200"); null when ATG has not reported one. */
export function atgHammerText(result: AtgLotResult, lot: AtgLineLot): string | null {
  if (result.kind !== "sold" || result.hammerPrice == null) return null;
  return formatWholeMoney(result.hammerPrice, resolveLotCurrency(lot));
}

/**
 * What a card or price row says for a lot run on ATG, in place of any LAX price: where to bid,
 * "Closed", the hammer of a sold lot or "Not sold". Null for lots LAX runs itself.
 */
export function atgLotLine(lot: AtgLineLot): AtgLineCopy | null {
  const result = atgLotResult(lot);
  return result ? atgLineCopy(result, atgHammerText(result, lot)) : null;
}

/**
 * The price a catalogue row prints for a lot: the shared ATG line for a lot run on ATG ("Bidding
 * On LAX Auctions", "Sold £9,200 hammer"), else the LAX figure the caller passes.
 */
export function lotRowPriceText(lot: AtgLineLot, laxPrice: string): string {
  const atg = atgLotLine(lot);
  return atg ? `${atg.label} ${atg.value}` : laxPrice;
}
