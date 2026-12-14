import type { SoldLot } from "@/lib/data/http/workspace-selling.schema";
import { formatMoney } from "@/lib/format-currency";
import { type ReceiveFigureVm, soldReceiveFigure } from "@/lib/seller/seller-commission.vm";
import { matchesEveryWord, searchParam } from "@/lib/workspace/list-search";
import { LONDON_TIME_ZONE, formatMoment } from "@auction/datetime";
import type { PayoutStatus } from "@auction/types";
import type { StatusBadgeShape, StatusBadgeTone } from "@auction/ui/lax/status-badge";

type Badge = { label: string; tone: StatusBadgeTone; shape: StatusBadgeShape };

/**
 * Where a sold lot's money stands, as the seller reads it: waiting on the buyer is neutral, paid
 * and on its way is information, in the bank is good news, and a payout that did not go through
 * asks for attention (the team is already on it).
 */
export const SOLD_STAGE_BADGE: Record<SoldLot["stage"], Badge> = {
  buyer_paying: { label: "Buyer paying", tone: "neutral", shape: "ring" },
  paid_by_buyer: { label: "Paid by buyer", tone: "info", shape: "dot" },
  in_payout: { label: "In payout", tone: "info", shape: "dot" },
  paid_out: { label: "Paid out", tone: "success", shape: "check" },
  payout_problem: { label: "Payout delayed", tone: "warning", shape: "alert" },
  refunded: { label: "Refunded", tone: "neutral", shape: "ring" },
};

/** A payout's state, in the seller's words. */
export const PAYOUT_STATUS_BADGE: Record<PayoutStatus, Badge> = {
  scheduled: { label: "Scheduled", tone: "neutral", shape: "ring" },
  sending: { label: "On its way", tone: "info", shape: "dot" },
  in_transit: { label: "On its way", tone: "info", shape: "dot" },
  paid: { label: "Paid", tone: "success", shape: "check" },
  failed: { label: "Delayed", tone: "warning", shape: "alert" },
  reversed: { label: "Delayed", tone: "warning", shape: "alert" },
  clawback_pending: { label: "Under review", tone: "warning", shape: "alert" },
  transfer_blocked: { label: "Under review", tone: "warning", shape: "alert" },
};

export type SoldStage = SoldLot["stage"];

export type SoldRecord = {
  lotId: string;
  title: string;
  /** "Autumn Modern British · lot 31 · sold 22 Oct" as facts. */
  meta: string[];
  hammer: string;
  /** What the seller receives, or where that figure stands ("After payment", "Being confirmed"). */
  receive: ReceiveFigureVm;
  badge: Badge;
  /** Where its money stands, for the "Money" filter. */
  stage: SoldStage;
  /** The payout it is on, when it is on one. */
  payoutHref: string | null;
  soldAt: number;
  year: number;
  hammerAmount: number;
};

export function payoutHref(payoutId: string): string {
  return `/selling/payouts/${encodeURIComponent(payoutId)}`;
}

/** A sold lot as the list shows it; the facts say when it sold and, once paid, when its payout moved. */
export function soldRecord(lot: SoldLot, now: Date): SoldRecord {
  const badge = SOLD_STAGE_BADGE[lot.stage];
  const settled = lot.payout?.settledAt;
  const day = (at: Date) =>
    formatMoment(at, LONDON_TIME_ZONE, now, { time: false, inSentence: true });
  return {
    lotId: lot.lotId,
    title: lot.lotTitle,
    meta: [
      lot.saleTitle,
      lot.lotNumber == null ? null : `lot ${lot.lotNumber}`,
      `sold ${day(lot.soldAt)}`,
      lot.soldAfterAuction ? "after the auction" : null,
      settled && lot.stage === "paid_out" ? `paid out ${day(settled)}` : null,
    ].filter((fact): fact is string => Boolean(fact)),
    hammer: formatMoney(lot.hammerPrice, "GBP"),
    receive: soldReceiveFigure(lot),
    badge,
    stage: lot.stage,
    payoutHref: lot.payout ? payoutHref(lot.payout.id) : null,
    soldAt: lot.soldAt.getTime(),
    year: lot.soldAt.getUTCFullYear(),
    hammerAmount: Number.parseFloat(lot.hammerPrice) || 0,
  };
}

export const SOLD_STAGES = Object.keys(SOLD_STAGE_BADGE) as SoldStage[];

export const SOLD_VIEWS = ["sold", "payouts"] as const;
export type SoldView = (typeof SOLD_VIEWS)[number];
export const SOLD_VIEW_LABEL: Record<SoldView, string> = { sold: "Sold", payouts: "Payouts" };

export const SOLD_SORTS = ["newest", "oldest", "highest"] as const;
export type SoldSort = (typeof SOLD_SORTS)[number];
export const SOLD_SORT_LABEL: Record<SoldSort, string> = {
  newest: "Newest",
  oldest: "Oldest",
  highest: "Highest hammer",
};

export type SoldListQuery = {
  view: SoldView;
  q: string;
  year: number | null;
  /** Where the money stands. */
  stage: SoldStage | null;
  sort: SoldSort;
};

function oneOf<T extends string>(values: readonly T[], raw: string | null): T | null {
  return raw && (values as readonly string[]).includes(raw) ? (raw as T) : null;
}

export function parseSoldListQuery(
  params: Readonly<Record<string, string | string[] | undefined>>,
): SoldListQuery {
  const year = Number.parseInt(searchParam(params.year) ?? "", 10);
  return {
    view: oneOf(SOLD_VIEWS, searchParam(params.tab)) ?? "sold",
    q: searchParam(params.q) ?? "",
    year: Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null,
    stage: oneOf(SOLD_STAGES, searchParam(params.stage)),
    sort: oneOf(SOLD_SORTS, searchParam(params.sort)) ?? "newest",
  };
}

export function soldListSearch(query: SoldListQuery): string {
  const params = new URLSearchParams({ tab: query.view });
  if (query.q) params.set("q", query.q);
  if (query.year) params.set("year", String(query.year));
  if (query.stage) params.set("stage", query.stage);
  if (query.sort !== "newest") params.set("sort", query.sort);
  return `?${params.toString()}`;
}

const SORTERS: Record<SoldSort, (a: SoldRecord, b: SoldRecord) => number> = {
  newest: (a, b) => b.soldAt - a.soldAt,
  oldest: (a, b) => a.soldAt - b.soldAt,
  highest: (a, b) => b.hammerAmount - a.hammerAmount,
};

export function soldInView(records: readonly SoldRecord[], query: SoldListQuery): SoldRecord[] {
  return records
    .filter(
      (record) =>
        (!query.year || record.year === query.year) &&
        (!query.stage || record.stage === query.stage) &&
        matchesEveryWord([record.title, ...record.meta], query.q),
    )
    .sort(SORTERS[query.sort]);
}

/** The years anything sold in, newest first, for the year filter. */
export function soldYears(records: readonly SoldRecord[]): number[] {
  return [...new Set(records.map((record) => record.year))].sort((a, b) => b - a);
}

export function isSoldListNarrowed(query: SoldListQuery): boolean {
  return Boolean(query.q || query.year || query.stage);
}

/** The money stages the listed works are in, in the order money moves, for the "Money" filter. */
export function soldStages(records: readonly SoldRecord[]): SoldStage[] {
  const present = new Set(records.map((record) => record.stage));
  return SOLD_STAGES.filter((stage) => present.has(stage));
}

export type SoldFilterKey = "year" | "stage";

export function appliedSoldFilters(query: SoldListQuery): { id: SoldFilterKey; label: string }[] {
  const chips: { id: SoldFilterKey; label: string }[] = [];
  if (query.year) chips.push({ id: "year", label: `Year: ${query.year}` });
  if (query.stage)
    chips.push({ id: "stage", label: `Money: ${SOLD_STAGE_BADGE[query.stage].label}` });
  return chips;
}
