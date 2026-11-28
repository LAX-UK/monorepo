import { atgLotBadge, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import {
  type AtgLotFacts,
  type AtgLotResult,
  type AtgPanelLot,
  atgLotFactsOf,
  atgLotResultIn,
} from "@/lib/catalog/atg-lot-result";
import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import type { LotBadgeCopy } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

type AtgPageSale = Parameters<typeof atgSalePhase>[0] & Pick<Sale, "startTime">;

/** What the lot page of a lot run on ATG draws in place of the LAX price block. */
export type AtgLotPageState = {
  phase: AtgSalePhase;
  result: AtgLotResult;
  badge: LotBadgeCopy;
  lot: AtgPanelLot;
};

/**
 * The state pill and panel facts of a lot page for an ATG-run lot, from the sale's phase and the
 * lot's ATG tags (read from the sale's lots, which the API tags). The result is worked out here,
 * once: a lot without tags is open before the auction closes and merely "closed" after it, never
 * guessed as sold or unsold. Null when LAX runs the lot.
 */
export function atgLotPageState(
  auction: Pick<Lot, "id" | "startingPrice" | "endTime">,
  sale: AtgPageSale,
  saleLots: ReadonlyArray<Pick<Lot, "id"> & AtgLotFacts> | null,
  estimateLine: string | null,
  now: Date,
): AtgLotPageState | null {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const tagged = saleLots?.find((l) => l.id === auction.id);
  const result = atgLotResultIn(tagged ? atgLotFactsOf(tagged) : {}, phase === "ended");
  return {
    phase,
    result,
    badge: atgLotBadge(phase, result, sale.startTime, now),
    lot: {
      id: auction.id,
      startingPrice: auction.startingPrice,
      estimateLine,
      endTime: auction.endTime,
      result,
    },
  };
}

/**
 * The offer an ATG lot's structured data makes. While the lot is open or upcoming: its starting
 * price and whether it can be had. Once it has closed, whatever the result: no price (LAX holds
 * none), and availability only when the result is known (sold out, or discontinued).
 */
export function atgSchemaOffer(
  phase: AtgSalePhase,
  result: AtgLotResult,
): { availability: string | null; startingPrice: boolean } {
  switch (result.kind) {
    case "sold":
      return { availability: "https://schema.org/SoldOut", startingPrice: false };
    case "not_sold":
      return { availability: "https://schema.org/Discontinued", startingPrice: false };
    case "closed":
      return { availability: null, startingPrice: false };
    case "open":
      return {
        availability:
          phase === "before" ? "https://schema.org/PreOrder" : "https://schema.org/InStock",
        startingPrice: true,
      };
  }
}
