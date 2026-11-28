import type { Lot } from "@auction/types";

/** What the public API says about a lot of an ATG-run sale. */
export type AtgLotFacts = Partial<
  Pick<Lot, "atgSaleState" | "atgClosed" | "atgSold" | "atgHammerPrice">
>;

/** The lot a lot page's panel speaks for: its result, and the catalogue figures it keeps showing. */
export type AtgPanelLot = Pick<Lot, "id" | "startingPrice"> &
  Partial<Pick<Lot, "marketingDetails">> & {
    /** Worked out once, from the lot's tags and its sale's phase. */
    result: AtgLotResult;
    /** The lot's own close, for "Sold on {day}"; the sale's end when we have none. */
    endTime?: Date | undefined;
    /** The estimate as the page prints it; null when there is none. */
    estimateLine?: string | null;
  };

/**
 * Where a lot of an ATG-run sale stands for a visitor. `closed` means ATG has ended the lot but
 * the auction is not closed yet, so there is no result to show; `sold` and `not_sold` come once
 * the auction is closed.
 */
export type AtgLotResult =
  | { kind: "open" }
  | { kind: "closed" }
  | { kind: "sold"; hammerPrice: string | null }
  | { kind: "not_sold" };

/**
 * The one place that reads a lot's ATG tags; null when the lot is not run on ATG. In an ended
 * sale a lot with no sold flag has no known result, so it reads as closed, never as not sold.
 */
export function atgLotResult(lot: AtgLotFacts): AtgLotResult | null {
  if (lot.atgSaleState === "ended") {
    if (lot.atgSold === undefined) return { kind: "closed" };
    return lot.atgSold
      ? { kind: "sold", hammerPrice: lot.atgHammerPrice ?? null }
      : { kind: "not_sold" };
  }
  if (lot.atgSaleState === "live") return { kind: lot.atgClosed === true ? "closed" : "open" };
  return null;
}

/** The ATG tags of a lot, and nothing else of it. */
export function atgLotFactsOf(lot: AtgLotFacts): AtgLotFacts {
  return {
    ...(lot.atgSaleState !== undefined ? { atgSaleState: lot.atgSaleState } : {}),
    ...(lot.atgClosed !== undefined ? { atgClosed: lot.atgClosed } : {}),
    ...(lot.atgSold !== undefined ? { atgSold: lot.atgSold } : {}),
    ...(lot.atgHammerPrice !== undefined ? { atgHammerPrice: lot.atgHammerPrice } : {}),
  };
}

/**
 * A lot's result read against its sale: once the sale is over (bidding finished, or the auction
 * closed) a lot with no tags reads as closed, never open and never guessed; a sale still running
 * only says whether ATG has ended the lot. For a lot whose own tags are missing.
 */
export function atgLotResultIn(lot: AtgLotFacts, saleOver: boolean): AtgLotResult {
  return atgLotResult({ ...lot, atgSaleState: saleOver ? "ended" : "live" }) ?? { kind: "open" };
}

/** Whether a lot is run on ATG: cards show no LAX status badge, clock or price for it. */
export function isAtgRunLot(lot: AtgLotFacts): boolean {
  return lot.atgSaleState !== undefined;
}
