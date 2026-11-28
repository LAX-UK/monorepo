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

/** What search engines are told about a lot run on ATG: never a LAX price as a result. */
export type AtgLotOffer = {
  availability:
    | "https://schema.org/PreOrder"
    | "https://schema.org/InStock"
    | "https://schema.org/OutOfStock"
    | "https://schema.org/SoldOut";
  /** The starting bid in major units; null once the lot has a result, which LAX does not price. */
  price: string | null;
};

/** What the lot page of a lot run on ATG draws in place of the LAX price block. */
export type AtgLotPageState = { badge: LifecycleBadgeVM; lot: AtgPanelLot; offer: AtgLotOffer };

/**
 * The structured-data offer of an ATG-run lot: the starting price and whether it can be bid on
 * before there is a result; once the auction is closed only the outcome, with no price.
 */
export function atgLotOffer(
  phase: AtgSalePhase,
  result: AtgLotResult,
  startingPrice: string,
): AtgLotOffer {
  if (result.kind === "sold") return { availability: "https://schema.org/SoldOut", price: null };
  if (result.kind === "not_sold") {
    return { availability: "https://schema.org/OutOfStock", price: null };
  }
  if (result.kind === "closed" || phase === "finished" || phase === "ended") {
    return { availability: "https://schema.org/OutOfStock", price: startingPrice };
  }
  return {
    availability: phase === "before" ? "https://schema.org/PreOrder" : "https://schema.org/InStock",
    price: startingPrice,
  };
}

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
    offer: atgLotOffer(phase, result, auction.startingPrice),
  };
}
