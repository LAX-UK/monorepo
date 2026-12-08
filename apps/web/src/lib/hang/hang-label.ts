import { atgLotLine } from "@/lib/catalog/atg-lot-line";
import { COUNTDOWN_DATE_BEYOND_MS, formatCountdownAnnounce } from "@/lib/format-countdown";
import { lotChargeCurrency } from "@/lib/format-currency";
import { formatHangMoney } from "@/lib/hang/hang-money";
import { lotEstimateLine } from "@/lib/lot-marketing-display";
import { lotWasSold } from "@/lib/lot/lot-outcome";
import { LONDON_TIME_ZONE, formatMoment, formatWhen } from "@auction/datetime";
import {
  type BuyerPremiumSaleTerms,
  lotHeadlineLabel,
  lotPriceHasBids,
  minorUnitsToMoneyString,
  parseMoneyToMinorUnits,
  premiumMinorFor,
  resolveBuyerPremiumSchedule,
} from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

/** Everything a wall label prints, as plain data: the page decides how it looks. */
export type HangLabelModel = {
  eyebrow: string;
  title: string;
  price: { qualifier?: string; value: string } | undefined;
  notes: string[];
  /** Set while the lot can still take bids, so the label may follow the live price. */
  live: { lotId: string; currency: string } | undefined;
};

export type HangLabelContext = {
  sale:
    | (Pick<Sale, "buyerPremiumRate" | "buyerPremiumTiers"> & Partial<Pick<Sale, "timeZone">>)
    | null;
  now: Date;
  /** Add "Shown framed" when the photograph shows a frame we have no size for. */
  shownFramed?: boolean;
};

/**
 * The hammer plus the buyer's premium: what the buyer paid, which is what a result shows. The
 * server's figure (`checkoutPricing`) when the lot carries it, else the shared resolver's. It
 * uses the domain maths directly (not the validators' pricing policies) to keep home and sale
 * cards light in the browser.
 */
export function soldPriceWithPremium(
  lot: Pick<Lot, "currentPrice" | "buyerPremiumRate"> & Partial<Pick<Lot, "checkoutPricing">>,
  sale: BuyerPremiumSaleTerms | null,
): string {
  if (lot.checkoutPricing) return lot.checkoutPricing.totalMajor;
  const { schedule } = resolveBuyerPremiumSchedule({ lotRate: lot.buyerPremiumRate, sale });
  const parsed = parseMoneyToMinorUnits(lot.currentPrice);
  const hammerMinor = parsed > 0n ? parsed : 0n;
  return minorUnitsToMoneyString(hammerMinor + premiumMinorFor(schedule, hammerMinor));
}

function lotEyebrow(lot: Pick<Lot, "lotNumber" | "id">): string {
  if (lot.lotNumber != null) return `Lot ${lot.lotNumber}`;
  return `Lot ${lot.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

type PriceAndNotes = Pick<HangLabelModel, "price" | "notes" | "live">;

function endedLabel(lot: Lot, ctx: HangLabelContext, currency: string): PriceAndNotes {
  if (lotWasSold(lot)) {
    return {
      price: {
        qualifier: "Sold for",
        value: formatHangMoney(soldPriceWithPremium(lot, ctx.sale), currency),
      },
      notes: [],
      live: undefined,
    };
  }
  const value = lot.resultPending ? "Ended" : "Not sold";
  return { price: { value }, notes: [], live: undefined };
}

/**
 * When a lot closes, by the same time rule as a sale's close: "Closes in 2 days 3 hours" within a
 * week, the shared date ("Closes Thu 12 Nov, 04:49 GMT", in the sale's zone) beyond it. A label
 * is drawn once and does not tick, so it counts to the minute: a seconds value would freeze. A
 * close that has passed is not "Closes 17 Nov": the lot is still open, and nothing is told.
 */
function closeNotes(endTime: Date, now: Date, zone: string): string[] {
  const msLeft = endTime.getTime() - now.getTime();
  if (msLeft <= 0) return [];
  if (msLeft <= COUNTDOWN_DATE_BEYOND_MS) return [`Closes in ${formatCountdownAnnounce(msLeft)}`];
  return [`Closes ${formatWhen(endTime, zone, now)}`];
}

function biddingLabel(lot: Lot, ctx: HangLabelContext, currency: string): PriceAndNotes {
  const live = { lotId: lot.id, currency };
  const closes = closeNotes(lot.endTime, ctx.now, ctx.sale?.timeZone || LONDON_TIME_ZONE);
  if (lot.status === "active") {
    return {
      price: {
        qualifier: lotHeadlineLabel("live", lotPriceHasBids(lot)),
        value: formatHangMoney(
          lotPriceHasBids(lot) ? lot.currentPrice : lot.startingPrice,
          currency,
        ),
      },
      notes: closes,
      live,
    };
  }
  // Scheduled: an estimate says more than an opening bid when staff have set one.
  const estimate = lotEstimateLine(lot);
  return {
    price: estimate
      ? { qualifier: "Estimate", value: estimate }
      : {
          qualifier: lotHeadlineLabel("scheduled", false),
          value: formatHangMoney(lot.startingPrice, currency),
        },
    notes: [
      `Opens ${formatMoment(lot.startTime, LONDON_TIME_ZONE, ctx.now, { inSentence: true })}`,
    ],
    live: undefined,
  };
}

function atgState(lot: Lot): PriceAndNotes | null {
  const line = atgLotLine(lot);
  if (!line) return null;
  return { price: { qualifier: line.label, value: line.value }, notes: [], live: undefined };
}

/**
 * The wall label for a lot: lot number, title, the figure that matters in its state (current bid,
 * opening bid or estimate, sold price with the buyer's premium) and when it closes or opens. A lot
 * run on ATG says where it is bid on or its ATG result, never a LAX price.
 */
export function hangLabelModel(lot: Lot, ctx: HangLabelContext): HangLabelModel {
  const currency = lotChargeCurrency(lot);
  const state =
    atgState(lot) ??
    (lot.status === "ended" ? endedLabel(lot, ctx, currency) : biddingLabel(lot, ctx, currency));
  return {
    eyebrow: lotEyebrow(lot),
    title: lot.title,
    ...state,
    notes: ctx.shownFramed ? [...state.notes, "Shown framed"] : state.notes,
  };
}
