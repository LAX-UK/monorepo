import { atgLotLine } from "@/lib/catalog/atg-lot-line";
import type { AtgLotFacts } from "@/lib/catalog/atg-lot-result";
import { formatWholeMoney, lotChargeCurrency } from "@/lib/format-currency";
import { soldPriceWithPremium } from "@/lib/hang/hang-label";
import { SERVER_CLOSE_OPTIONS, classifyLotLifecycle } from "@/lib/lot/lot-lifecycle";
import {
  type BuyerPremiumSaleTerms,
  type CardPriceLine,
  cardPriceLine,
  lotPriceHasBids,
} from "@auction/domain";
import type { Lot, LotTimingSource, Sale } from "@auction/types";
import { toLotCardTimingVM } from "@auction/validators";

type LotCardLineSale =
  | (Pick<Sale, "status" | "deliveryMode"> & Partial<Pick<Sale, "allowOnlineBidsBeforeGoLive">>)
  | null;

/** What a public card needs to say about a lot's price and clock. */
export type LotCardLineSource = Pick<
  Lot,
  | "id"
  | "status"
  | "winnerId"
  | "currentPrice"
  | "startingPrice"
  | "auctionType"
  | "buyNowPrice"
  | "marketingDetails"
  | "buyerPremiumRate"
> &
  Partial<Pick<Lot, "checkoutPricing">> &
  LotTimingSource &
  AtgLotFacts & {
    hasWinner?: boolean | undefined;
    resultPending?: boolean | undefined;
    /** Tagged by a list that draws lots without their sale: the sale is in-room only. */
    inRoomOnly?: boolean | undefined;
  };

/**
 * What a card knows of a sale it is not given, when the list tagged its lot as in-room only: that
 * is all the lifecycle needs to leave out the web clock and call the lot an in-room one.
 */
const IN_ROOM_ONLY_SALE: NonNullable<LotCardLineSale> = {
  status: "active",
  deliveryMode: "onsite",
};

/** The card line as plain data, so a server page can hand it to the ticking client piece. */
export type LotCardLineModel = {
  label: string;
  /** The figure as printed ("£4,200"); `null` when the lot has no price to show. */
  value: string | null;
  time: CardPriceLine["time"];
  /** ISO instants the clock counts to or from. */
  startsAt: string | null;
  endsAt: string | null;
  /** The lot is run on ATG: the line already says where it stands, so no status badge repeats it. */
  external?: true;
  /** The value names the partner's site ("On ATG"), so the card marks it with the outbound arrow. */
  outbound?: true;
};

/**
 * The buyer's price of a sold lot: the server's total when it sent one, else hammer plus the
 * premium the shared resolver gives. Without the sale's premium or a rate of the lot's own there
 * is nothing safe to add, so no price is given. Cards and the quick look both read it here.
 */
export function lotSoldForWithPremium(
  lot: Pick<Lot, "currentPrice" | "buyerPremiumRate"> & Partial<Pick<Lot, "checkoutPricing">>,
  premiumSale: BuyerPremiumSaleTerms | null | undefined,
): string | null {
  if (lot.checkoutPricing) return lot.checkoutPricing.totalMajor;
  if (!premiumSale && lot.buyerPremiumRate == null) return null;
  return soldPriceWithPremium(lot, premiumSale ?? null);
}

function soldForWithPremium(
  lot: LotCardLineSource,
  lifecycle: string,
  premiumSale: BuyerPremiumSaleTerms | null | undefined,
): string | null {
  return lifecycle === "endedSold" ? lotSoldForWithPremium(lot, premiumSale) : null;
}

/** Whether a status badge still earns its place: the line already says anything with a clock. */
export function lotCardShowsStatusBadge(model: LotCardLineModel): boolean {
  if (model.external) return false;
  return model.time === "ended" || model.time === "none";
}

function estimateOf(lot: LotCardLineSource): { low: string; high: string } | null {
  const estimate = lot.marketingDetails?.estimate;
  return estimate?.low && estimate.high ? { low: estimate.low, high: estimate.high } : null;
}

/**
 * The one price and time line for a public card: the lot page's own headline for the lot's
 * lifecycle, so the card and the page can never disagree. A lot run on ATG has no LAX price or
 * clock: its line says where it is bid on, or its ATG result.
 */
export function lotCardLineModel(
  lot: LotCardLineSource,
  now: Date,
  opts: {
    /** The parent sale, when known, so the lifecycle knows about the room. */
    sale?: LotCardLineSale;
    /** The sale's premium, so a sold lot reads the buyer's price, as the lot page does. */
    premiumSale?: BuyerPremiumSaleTerms | null;
  } = {},
): LotCardLineModel {
  const atg = atgLotLine(lot, now);
  if (atg) return { ...atg, time: "none", startsAt: null, endsAt: null, external: true };
  const sale = opts.sale ?? (lot.inRoomOnly ? IN_ROOM_ONLY_SALE : null);
  const lifecycle = classifyLotLifecycle(lot, sale, now.getTime(), SERVER_CLOSE_OPTIONS).kind;
  const currency = lotChargeCurrency(lot);
  const line = cardPriceLine({
    lifecycle,
    bidCount: lotPriceHasBids(lot) ? 1 : 0,
    amounts: {
      starting: lot.startingPrice,
      current: lot.currentPrice,
      hammer: lifecycle === "endedSold" ? lot.currentPrice : null,
      soldForWithPremium: soldForWithPremium(lot, lifecycle, opts.premiumSale),
    },
    estimate: estimateOf(lot),
    // Cards print whole pounds; invoices and receipts keep their pence elsewhere.
    format: { money: (amount) => formatWholeMoney(amount, currency) },
  });
  const timing = toLotCardTimingVM(lot);
  return {
    label: line.label,
    value: line.value,
    time: line.time,
    startsAt: timing.startTime,
    endsAt: timing.endTime,
  };
}
