import { atgLotLine } from "@/lib/catalog/atg-lot-line";
import type { AtgLotFacts } from "@/lib/catalog/atg-lot-result";
import { formatMoney, lotChargeCurrency } from "@/lib/format-currency";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { lotHeadlineLabel, lotPriceHasBids } from "@auction/domain";
import type { Lot } from "@auction/types";

export type LotPriceDisplay = {
  label: string;
  value: string;
};

type LotPriceDisplaySource = Pick<
  Lot,
  | "status"
  | "winnerId"
  | "currentPrice"
  | "auctionType"
  | "buyNowPrice"
  | "startingPrice"
  | "marketingDetails"
> &
  AtgLotFacts & {
    hasWinner?: boolean;
    resultPending?: boolean;
  };

function money(amount: string, lot: LotPriceDisplaySource): string {
  return formatMoney(amount, lotChargeCurrency(lot));
}

/** Human-readable price label + formatted value for marketing cards,
 * derived from lot status, auction type, and price fields (no separate estimate range on Lot).
 */
export function lotPriceDisplay(lot: LotPriceDisplaySource): LotPriceDisplay {
  const atg = atgLotLine(lot);
  if (atg) return atg;
  if (lot.status === "cancelled") {
    return { label: "Withdrawn", value: "—" };
  }

  if (lot.status === "ended") {
    if (lot.resultPending) return { label: "Ended", value: "—" };
    if (lotWasSold(lot)) {
      return { label: "Sold for", value: money(lot.currentPrice, lot) };
    }
    return { label: "Unsold", value: "—" };
  }

  if (lot.auctionType === "buy_it_now" && lot.buyNowPrice) {
    return { label: "Buy now", value: money(lot.buyNowPrice, lot) };
  }

  if (lot.auctionType === "dutch" && lot.status === "active") {
    return { label: "Current price", value: money(lot.currentPrice, lot) };
  }

  if (lot.auctionType === "english" || lot.auctionType === "sealed") {
    if (lot.status === "active" && lotPriceHasBids(lot)) {
      return { label: lotHeadlineLabel("live", true), value: money(lot.currentPrice, lot) };
    }
    return { label: lotHeadlineLabel("live", false), value: money(lot.startingPrice, lot) };
  }

  return { label: lotHeadlineLabel("scheduled", false), value: money(lot.startingPrice, lot) };
}
