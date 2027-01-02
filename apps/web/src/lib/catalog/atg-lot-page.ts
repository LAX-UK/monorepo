import { atgLotBadge, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import {
  type AtgLotFacts,
  type AtgLotResult,
  type AtgPanelLot,
  atgLotFactsOf,
  atgLotResult,
  atgLotResultIn,
  atgResultWatchable,
} from "@/lib/catalog/atg-lot-result";
import { ATG_ON_LABEL, type AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import type { LotBadgeCopy } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

type AtgPageSale = Parameters<typeof atgSalePhase>[0] & Pick<Sale, "startTime">;

/** What the lot page of a lot run on ATG draws in place of the LAX price block. */
export type AtgLotPageState = {
  /** Null when the lot's sale did not load: only the lot's own tags are known. */
  phase: AtgSalePhase | null;
  result: AtgLotResult;
  badge: LotBadgeCopy;
  lot: AtgPanelLot;
};

/** What a private enquiry calls the lot. */
type AtgLotNaming = Partial<Pick<Lot, "title" | "lotNumber">>;

function lotNaming(lot: AtgLotNaming): AtgLotNaming {
  return {
    ...(lot.title !== undefined ? { title: lot.title } : {}),
    ...(lot.lotNumber !== undefined ? { lotNumber: lot.lotNumber } : {}),
  };
}

/**
 * Whether the lot page offers Watch: only while the lot is known to be open. When the sale did not
 * load there is no phase to say so, and the lot gets none.
 */
export function atgLotPageWatchable(state: Pick<AtgLotPageState, "phase" | "result">): boolean {
  return state.phase !== null && atgResultWatchable(state.result);
}

const NEUTRAL_BADGE: LotBadgeCopy = { label: ATG_ON_LABEL, tone: "neutral", dot: false };

/**
 * The same state for a lot that is run on ATG (its own tags say so) when its sale did not load.
 * There is no phase to read, so the badge and panel say only where the lot is bid on, or its
 * result. The lot page never falls back to LAX bidding for such a lot.
 */
export function atgLotNeutralState(
  auction: Pick<Lot, "id" | "startingPrice" | "endTime"> & AtgLotNaming & AtgLotFacts,
  estimateLine: string | null,
  now: Date,
): AtgLotPageState {
  const result = atgLotResult(atgLotFactsOf(auction)) ?? ({ kind: "open" } as const);
  return {
    phase: null,
    result,
    badge:
      result.kind === "open" ? NEUTRAL_BADGE : atgLotBadge("ended", result, auction.endTime, now),
    lot: {
      ...lotNaming(auction),
      id: auction.id,
      startingPrice: auction.startingPrice,
      estimateLine,
      endTime: auction.endTime,
      result,
    },
  };
}

/**
 * The state pill and panel facts of a lot page for an ATG-run lot, from the sale's phase and the
 * lot's ATG tags (read from the sale's lots, which the API tags). The result is worked out here,
 * once: a lot without tags is open before the auction closes and merely "closed" after it, never
 * guessed as sold or unsold. Null when LAX runs the lot.
 */
export function atgLotPageState(
  auction: Pick<Lot, "id" | "startingPrice" | "endTime"> & AtgLotNaming,
  sale: AtgPageSale,
  saleLots: ReadonlyArray<Pick<Lot, "id"> & AtgLotFacts> | null,
  estimateLine: string | null,
  now: Date,
): AtgLotPageState | null {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const tagged = saleLots?.find((l) => l.id === auction.id);
  const result = atgLotResultIn(tagged ? atgLotFactsOf(tagged) : {}, phase);
  return {
    phase,
    result,
    badge: atgLotBadge(phase, result, sale.startTime, now),
    lot: {
      ...lotNaming(auction),
      id: auction.id,
      startingPrice: auction.startingPrice,
      estimateLine,
      endTime: auction.endTime,
      result,
    },
  };
}

/**
 * The offer an ATG lot's structured data makes: while the lot is open or upcoming, its starting
 * price and whether it can be had. Once it has closed, whatever the result, no offer at all: LAX
 * holds no price for it, and an offer with no price is not valid.
 */
export function atgSchemaOffer(
  phase: AtgSalePhase,
  result: AtgLotResult,
): { availability: string } | null {
  if (result.kind !== "open") return null;
  return {
    availability: phase === "before" ? "https://schema.org/PreOrder" : "https://schema.org/InStock",
  };
}
