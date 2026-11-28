import { type AtgLotFacts, type AtgLotResult, atgLotResult } from "@/lib/catalog/atg-lot-result";
import { formatAtgDay } from "@/lib/catalog/atg-moment";
import { type AtgLineCopy, atgLineCopy } from "@/lib/catalog/atg-public-copy";
import { formatWholeMoney, lotChargeCurrency } from "@/lib/format-currency";
import type { Lot } from "@auction/types";

/** What reads a lot's ATG tags, and the currency it is charged in. */
type AtgLineLot = AtgLotFacts & Partial<Pick<Lot, "marketingDetails" | "status" | "startTime">>;

/** The hammer as a card prints it ("£9,200"); null when ATG has not reported one. */
export function atgHammerText(result: AtgLotResult, lot: AtgLineLot): string | null {
  if (result.kind !== "sold" || result.hammerPrice == null) return null;
  return formatWholeMoney(result.hammerPrice, lotChargeCurrency(lot));
}

/**
 * What a card or price row says for a lot run on ATG, in place of any LAX price: where to bid,
 * "Closed", the hammer of a sold lot or "Not sold". A lot that has not opened yet (read as
 * scheduled) says when bidding opens, never "Bidding". Null for lots LAX runs itself.
 */
export function atgLotLine(lot: AtgLineLot, now: Date = new Date()): AtgLineCopy | null {
  const result = atgLotResult(lot);
  if (!result) return null;
  const notOpenYet = result.kind === "open" && lot.status === "scheduled" && lot.startTime;
  const opensOn = notOpenYet && lot.startTime ? formatAtgDay(new Date(lot.startTime), now) : null;
  return atgLineCopy(result, atgHammerText(result, lot), opensOn);
}
