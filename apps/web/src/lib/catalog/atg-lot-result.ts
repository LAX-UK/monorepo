import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import type { Lot } from "@auction/types";

/** What the public API says about a lot of an ATG-run sale. */
export type AtgLotFacts = Partial<
  Pick<Lot, "atgSaleState" | "atgClosed" | "atgSold" | "atgHammerPrice">
>;

/** The lot a lot page's panel speaks for: its result, and the catalogue figures it keeps showing. */
export type AtgPanelLot = Pick<Lot, "id" | "startingPrice"> &
  Partial<Pick<Lot, "marketingDetails" | "title" | "lotNumber">> & {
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

/** The one place that reads a lot's ATG tags; null when the lot is not run on ATG. */
export function atgLotResult(lot: AtgLotFacts): AtgLotResult | null {
  if (lot.atgSaleState === "ended") {
    // The API gives every lot of a closed auction its result; without one, say only "closed".
    if (lot.atgSold === undefined) return { kind: "closed" };
    return lot.atgSold
      ? { kind: "sold", hammerPrice: lot.atgHammerPrice ?? null }
      : { kind: "not_sold" };
  }
  if (lot.atgSaleState === "live") return { kind: lot.atgClosed === true ? "closed" : "open" };
  return null;
}

/**
 * A lot run on ATG is watched while it can still be bid on: before, live and closing, when its
 * result is still open.
 */
export function atgResultWatchable(result: AtgLotResult): boolean {
  return result.kind === "open";
}

/** True once bidding on a lot run on ATG has closed, by its own tags. False for a lot LAX runs. */
export function atgLotWatchClosed(lot: AtgLotFacts): boolean {
  const result = atgLotResult(lot);
  return result !== null && !atgResultWatchable(result);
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
 * A lot's result read against its sale's phase, for a lot whose own tags are missing or still say
 * open. Once the auction is closed it gives every lot its result. Once ATG has ended every lot
 * (`finished`), a lot not yet seen as ended is closed, not live. Before that, only what ATG has
 * said of the lot counts.
 */
export function atgLotResultIn(lot: AtgLotFacts, phase: AtgSalePhase): AtgLotResult {
  if (phase === "ended") {
    return atgLotResult({ ...lot, atgSaleState: "ended" }) ?? { kind: "open" };
  }
  const result = atgLotResult({ ...lot, atgSaleState: "live" }) ?? { kind: "open" };
  return phase === "finished" && result.kind === "open" ? { kind: "closed" } : result;
}
