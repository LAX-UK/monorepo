import type { GalleryImage, LotStatus } from "@auction/types";
import { minorUnitsToMoneyString, parseMoneyToMinorUnits } from "./money-compare.js";

/**
 * How long after an externally run (ATG) auction closes its results may still be on their way.
 * Past this, a closed auction with nothing sold is a finished result, not a pending one.
 */
export const EXTERNAL_RESULTS_SETTLING_MS = 24 * 60 * 60 * 1000;

/** The platform's currency; a sale's lots are all charged in it. */
const RESULTS_CURRENCY = "GBP";

/** How many of a sale's best-selling lots its results summary lists. */
export const TOP_RESULT_LOTS_PER_SALE = 4;

/** The lot facts a results summary reads. The caller supplies the premium rule. */
export type SaleResultLot = {
  id: string;
  lotNumber: number | null;
  title: string;
  /** The lot's pictures, as stored; only the first is read, for the top-lots list. */
  images: string[];
  /** The lot is publicly listed (not withdrawn or voided); only such lots enter the top-lots list. */
  listable: boolean;
  status: LotStatus;
  /** Hammer price, major units. */
  currentPrice: string;
  /** The hammer found a buyer (LAX lots). */
  hasWinner: boolean;
  /**
   * The winner did not pay and the lot is being offered on, so it has no result to publish yet.
   * It is counted neither as sold nor as unsold, and no price of it is added to a total.
   */
  resultPending?: boolean;
  /** The lot's scheduled close. */
  endTime: Date;
  /** Set when a late bid moved the close. */
  extendedUntil: Date | null;
  /** The sale is run on ATG and this is one of its lots. */
  external: boolean;
  /** For an external lot of a closed auction: it sold there. */
  externalSold: boolean;
};

export type SaleResultsSaleContext = {
  status: "draft" | "scheduled" | "active" | "ended" | "cancelled";
  endTime: Date;
  /** The sale is owned by ATG and its auction is `live` or `ended` there. */
  externalState: "live" | "ended" | null;
  /** The closed external auction has reported at least one sold lot. */
  externalResultsLanded: boolean;
};

/** One of a sale's best-selling lots, as the home page and the results rows list it. */
export type SaleResultTopLot = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  /** The primary picture only (empty when the lot has none), in the shape lot previews use. */
  images: string[];
  /** Added when the response is presented, aligned with `images`; never computed here. */
  imageAssets?: GalleryImage[];
  /**
   * Hammer plus buyer's premium in minor units. Null for a lot of a sale run on ATG: LAX holds
   * no price for those.
   */
  price: { amountMinor: number; currency: string } | null;
};

export type SaleResultsSummary =
  | {
      /** Lots are still closing or waiting for an external result: show no figures yet. */
      state: "finalising";
      pendingLotCount: number;
    }
  | {
      state: "final";
      lotCount: number;
      soldCount: number;
      currency: string;
      /**
       * Hammer plus buyer's premium over every sold lot. Null for a sale run on ATG: LAX holds
       * no price for those lots, so no money total is made up.
       */
      totalWithPremium: string | null;
      /** The sold lot with the highest price including premium; null for a sale run on ATG. */
      topLot: { lotId: string; priceWithPremium: string } | null;
      /**
       * Up to four sold lots, highest price including premium first (ties by lot number). For a
       * sale run on ATG the lots carry no price and are listed by lot number. Withdrawn, unsold
       * and still-open lots are never listed.
       *
       * Only list reads (the sales list) fill this. The sale detail read returns `[]` by design,
       * which does not mean nothing sold: use `soldCount` for that.
       */
      topLots: SaleResultTopLot[];
      /** The sale was sold on ATG ("Sold at LAX Auctions"): its lots show no LAX price. */
      soldAtLaxAuctions: boolean;
      /** When the last lot closed. */
      endedAt: string;
    };

type Outcome = "pending" | "sold" | "unsold" | "excluded";

function lotCloseTime(lot: SaleResultLot): Date {
  return lot.extendedUntil && lot.extendedUntil > lot.endTime ? lot.extendedUntil : lot.endTime;
}

type TopCandidate = { lot: SaleResultLot; priceMinor: bigint | null };

/** Highest price first, then the lower lot number; lots with no number or price come last. */
function compareTopCandidates(a: TopCandidate, b: TopCandidate): number {
  const aPrice = a.priceMinor ?? -1n;
  const bPrice = b.priceMinor ?? -1n;
  if (aPrice !== bPrice) return aPrice > bPrice ? -1 : 1;
  const aNumber = a.lot.lotNumber ?? Number.POSITIVE_INFINITY;
  const bNumber = b.lot.lotNumber ?? Number.POSITIVE_INFINITY;
  if (aNumber !== bNumber) return aNumber < bNumber ? -1 : 1;
  return a.lot.id < b.lot.id ? -1 : a.lot.id > b.lot.id ? 1 : 0;
}

function toTopLot({ lot, priceMinor }: TopCandidate): SaleResultTopLot {
  return {
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    title: lot.title,
    images: lot.images.slice(0, 1),
    price:
      priceMinor === null ? null : { amountMinor: Number(priceMinor), currency: RESULTS_CURRENCY },
  };
}

/** Whether the sale has reached the point where its results are worth showing. */
export function saleHasResultsPhase(
  sale: Pick<SaleResultsSaleContext, "status" | "externalState">,
) {
  return sale.status === "ended" || sale.externalState === "ended";
}

function lotOutcome(lot: SaleResultLot, sale: SaleResultsSaleContext, now: Date): Outcome {
  if (lot.external) {
    if (sale.externalState === "live") return "pending";
    if (lot.externalSold) return "sold";
    const settling = now.getTime() - sale.endTime.getTime() < EXTERNAL_RESULTS_SETTLING_MS;
    return !sale.externalResultsLanded && settling ? "pending" : "unsold";
  }
  switch (lot.status) {
    case "active":
      // Still bidding, including a soft-close extension.
      return "pending";
    case "ended":
      if (lot.resultPending) return "excluded";
      return lot.hasWinner ? "sold" : "unsold";
    default:
      // Draft, scheduled, withdrawn and voided lots are not part of a result.
      return "excluded";
  }
}

/**
 * The results of a sale, or `null` before it has any. While any lot is still bidding or awaiting
 * an external result the state is `finalising` and carries no figures, so partial counts are never
 * published. Once every counted lot is decided it is `final`. Withdrawn and voided lots are not
 * counted. Pure: the caller reads the lots and supplies `withPremium`.
 */
export function summariseSaleResults<L extends SaleResultLot>(input: {
  sale: SaleResultsSaleContext;
  lots: readonly L[];
  now: Date;
  /** Hammer plus buyer's premium for one lot, major units. */
  withPremium: (lot: L) => string;
}): SaleResultsSummary | null {
  const { sale, lots, now } = input;
  if (!saleHasResultsPhase(sale)) return null;

  let pending = 0;
  let unsold = 0;
  let sold = 0;
  let totalMinor = 0n;
  const soldCandidates: TopCandidate[] = [];
  let endedAt: Date | null = null;

  for (const lot of lots) {
    const outcome = lotOutcome(lot, sale, now);
    if (outcome === "excluded") continue;
    if (outcome === "pending") {
      pending += 1;
      continue;
    }
    const close = lotCloseTime(lot);
    if (!lot.external && (!endedAt || close > endedAt)) endedAt = close;
    if (outcome === "unsold") {
      unsold += 1;
      continue;
    }
    sold += 1;
    if (lot.external) {
      soldCandidates.push({ lot, priceMinor: null });
      continue;
    }
    const priceMinor = parseMoneyToMinorUnits(input.withPremium(lot));
    totalMinor += priceMinor;
    soldCandidates.push({ lot, priceMinor });
  }

  if (pending > 0) return { state: "finalising", pendingLotCount: pending };
  // The top price is ranked over every sold lot; only the listed lots are limited to public ones.
  const ranked = soldCandidates.sort(compareTopCandidates);
  const best = ranked[0];
  const listed = ranked.filter((c) => c.lot.listable).slice(0, TOP_RESULT_LOTS_PER_SALE);
  return {
    state: "final",
    lotCount: sold + unsold,
    soldCount: sold,
    currency: RESULTS_CURRENCY,
    totalWithPremium: sale.externalState ? null : minorUnitsToMoneyString(totalMinor),
    topLot:
      best?.priceMinor != null
        ? { lotId: best.lot.id, priceWithPremium: minorUnitsToMoneyString(best.priceMinor) }
        : null,
    topLots: listed.map(toTopLot),
    soldAtLaxAuctions: sale.externalState !== null,
    endedAt: (endedAt ?? sale.endTime).toISOString(),
  };
}
