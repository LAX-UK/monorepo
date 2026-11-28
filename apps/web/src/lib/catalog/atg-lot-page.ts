import { atgLotBadge, atgSalePhase } from "@/lib/catalog/atg-catalog-display";
import {
  type AtgLotFacts,
  type AtgPanelLot,
  atgLotFactsOf,
  atgLotResultIn,
} from "@/lib/catalog/atg-lot-result";
import type { LifecycleBadgeVM } from "@/lib/lot/lot-lifecycle";
import type { Lot, Sale } from "@auction/types";

type AtgPageSale = Parameters<typeof atgSalePhase>[0] & Pick<Sale, "startTime">;

/** What the lot page of a lot run on ATG draws in place of the LAX price block. */
export type AtgLotPageState = { badge: LifecycleBadgeVM; lot: AtgPanelLot };

/**
 * The state pill and panel facts of a lot page for an ATG-run lot, from the sale's phase and the
 * lot's ATG tags (read from the sale's lots, which the API tags). Null when LAX runs the lot.
 */
export function atgLotPageState(
  auction: Pick<Lot, "id" | "startingPrice">,
  sale: AtgPageSale,
  saleLots: ReadonlyArray<Pick<Lot, "id"> & AtgLotFacts> | null,
  estimateLine: string | null,
  now: Date,
): AtgLotPageState | null {
  const phase = atgSalePhase(sale, now);
  if (!phase) return null;
  const tagged = saleLots?.find((l) => l.id === auction.id);
  const facts = tagged ? atgLotFactsOf(tagged) : {};
  const result = atgLotResultIn(facts, phase === "ended");
  return {
    badge: atgLotBadge(phase, result, sale.startTime, now),
    lot: { id: auction.id, startingPrice: auction.startingPrice, estimateLine, ...facts },
  };
}
