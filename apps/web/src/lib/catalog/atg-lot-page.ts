import { atgLotBadge, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import {
  type AtgLotFacts,
  type AtgLotResult,
  type AtgPanelLot,
  atgLotFactsOf,
  atgLotResultIn,
} from "@/lib/catalog/atg-lot-result";
import type { AtgSalePhase } from "@/lib/catalog/atg-public-copy";
import type { LifecycleBadgeVM } from "@/lib/lot/lot-lifecycle";
import type { Lot, Sale } from "@auction/types";

type AtgPageSale = Parameters<typeof atgSalePhase>[0] & Pick<Sale, "startTime">;

/** What the lot page of a lot run on ATG draws in place of the LAX price block. */
export type AtgLotPageState = {
  phase: AtgSalePhase;
  result: AtgLotResult;
  badge: LifecycleBadgeVM;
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

/** What search engines are told about an ATG-run lot's offer. */
export type AtgSchemaOffer = {
  /** schema.org availability; null says nothing (closed, no result yet). */
  availability: string | null;
  /** Whether the starting price is quoted: only while the lot can still be bid on. */
  quotePrice: boolean;
};

export function atgSchemaOffer(phase: AtgSalePhase, result: AtgLotResult): AtgSchemaOffer {
  return { availability: atgSchemaAvailability(phase, result), quotePrice: result.kind === "open" };
}

function atgSchemaAvailability(phase: AtgSalePhase, result: AtgLotResult): string | null {
  switch (result.kind) {
    case "sold":
      return "https://schema.org/SoldOut";
    case "not_sold":
      return "https://schema.org/Discontinued";
    case "closed":
      return null;
    case "open":
      return phase === "before" ? "https://schema.org/PreOrder" : "https://schema.org/InStock";
  }
}
