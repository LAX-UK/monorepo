import { type AtgLotResult, atgLotResult } from "@/lib/catalog/atg-lot-result";
import {
  ATG_LOT_CLOSED_LABEL,
  type AtgSalePhase,
  atgLotBadgeLabel,
} from "@/lib/catalog/atg-public-copy";
import type { LifecycleBadgeVM } from "@/lib/lot/lot-lifecycle";
import type { Lot, Sale } from "@auction/types";
import { isAtgOwnedCatalogSale } from "@auction/validators";

type AtgSaleFields = Pick<
  Sale,
  "status" | "sellingPlatform" | "atgAuctionState" | "atgDistribution"
>;

/** What the phase reads, beyond ownership: the times and whether ATG has ended every lot. */
type AtgPhaseFields = AtgSaleFields & Pick<Sale, "startTime" | "endTime" | "atgBiddingClosed">;

/**
 * A sale run on ATG is an online sale to every visitor: it is bid on at LAX Auctions, never in a
 * saleroom, so LAX's in-person, preview and visit UI must not apply to it whatever format the LAX
 * record carries. Public reads only; staff screens show the record as it is.
 */
export function atgPublicSale<T extends Pick<Sale, "sellingPlatform" | "deliveryMode">>(
  sale: T,
): T {
  return sale.sellingPlatform === "atg" && sale.deliveryMode !== "online"
    ? { ...sale, deliveryMode: "online" }
    : sale;
}

/** Live/ended state of an ATG-owned sale, or null for LAX and free sales. */
export function atgCatalogState(sale: AtgSaleFields | null | undefined): "live" | "ended" | null {
  if (!sale || !isAtgOwnedCatalogSale(sale)) return null;
  return sale.atgAuctionState === "ended" ? "ended" : "live";
}

/**
 * Where an ATG-run sale stands for a visitor. Null for LAX and free sales. The single place that
 * decides the phase; every public surface reads it.
 *
 * Once staff close the auction it is `ended`. Before that, ATG's own report decides: every lot
 * ended is `finished` (results to follow); past the sale's end time with lots still open is
 * `closing`; before the start is `before`; otherwise `live`.
 */
export function atgSalePhase(
  sale: AtgPhaseFields | null | undefined,
  now: Date = new Date(),
): AtgSalePhase | null {
  if (!sale) return null;
  const state = atgCatalogState(sale);
  if (!state) return null;
  if (state === "ended") return "ended";
  if (liveStatus(sale.startTime, now) === "scheduled") return "before";
  if (sale.atgBiddingClosed === true) return "finished";
  return new Date(sale.endTime).getTime() <= now.getTime() ? "closing" : "live";
}

/** Pill tone of a lot that has not ended: neutral while open or closing, never LAX's red live. */
const ATG_OPEN_BADGE_TONE: Record<Exclude<AtgSalePhase, "ended">, LifecycleBadgeVM["tone"]> = {
  before: "upcoming",
  live: "muted",
  closing: "muted",
  finished: "ended",
};

function liveStatus(startTime: Date | string, now: Date): "scheduled" | "active" {
  return new Date(startTime).getTime() > now.getTime() ? "scheduled" : "active";
}

/**
 * Display copy of an ATG-owned sale: the LAX row stays `draft`, but badges, timers and
 * filters should read it as upcoming, live or ended. Never use the result for bidding or
 * registration gates.
 */
export function atgDisplaySale<T extends AtgSaleFields & Pick<Sale, "startTime">>(
  sale: T,
  now: Date = new Date(),
): T {
  const state = atgCatalogState(sale);
  if (!state) return sale;
  return { ...sale, status: state === "ended" ? "ended" : liveStatus(sale.startTime, now) };
}

/** Lot state pill for ATG-owned sales; LAX lifecycle would read the draft lot as "Preview". */
export function atgLotBadge(
  phase: AtgSalePhase,
  result: AtgLotResult,
  startTime: Date,
  now: Date = new Date(),
): LifecycleBadgeVM {
  if (result.kind === "sold") return { label: "Sold", tone: "ended", pulse: false };
  if (result.kind === "not_sold") return { label: "Not sold", tone: "ended", pulse: false };
  if (result.kind === "closed" || phase === "ended" || phase === "finished") {
    return { label: ATG_LOT_CLOSED_LABEL, tone: "ended", pulse: false };
  }
  return {
    label: atgLotBadgeLabel(phase, startTime, now),
    tone: ATG_OPEN_BADGE_TONE[phase],
    pulse: false,
  };
}

/**
 * Display copy of a lot in an ATG-owned sale: tagged with the sale's state and read as active,
 * closed, or Sold/Unsold from the ATG result, so no surface shows the LAX draft.
 */
export function atgDisplayLot<T extends Lot>(
  lot: T,
  sale: AtgSaleFields | null | undefined,
  now: Date = new Date(),
): T {
  const state = atgCatalogState(sale);
  const tagged =
    state && lot.status === "draft" && !lot.atgSaleState ? { ...lot, atgSaleState: state } : lot;
  return displayLotForState(tagged, now);
}

/** Public lot lists, where the API tags lots of ATG-owned sales with `atgSaleState`. */
export function atgDisplayListLot<T extends Lot>(lot: T, now: Date = new Date()): T {
  return displayLotForState(lot, now);
}

function displayLotForState<T extends Lot>(lot: T, now: Date): T {
  const result = atgLotResult(lot);
  if (!result || lot.status !== "draft") return lot;
  if (result.kind === "open") return { ...lot, status: liveStatus(lot.startTime, now) };
  return { ...lot, status: "ended", winnerId: null, hasWinner: result.kind === "sold" };
}
