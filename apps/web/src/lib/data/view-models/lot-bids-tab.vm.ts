import type { ScheduledMaximum } from "@/lib/data/dto/dashboard-dtos";
import type { Bid } from "@auction/types";
import { toRequiredIsoString } from "@auction/validators";

export type LotBidTableRow = {
  id: string;
  amount: string;
  isWinning: boolean;
  isAutoBid: boolean;
  maxAutoBidAmount: string | null;
  autoBidStepAmount: string | null;
  bidderId: string | null;
  bidderLabel: string;
  placedAtIso: string;
};

/** A maximum left before the lot opened; it is bid for the bidder from the opening. */
export type LotScheduledMaximumRow = {
  id: string;
  /** What the bidder is prepared to pay up to, never a price anyone has bid. */
  maxAmount: string;
  bidderId: string;
  bidderLabel: string;
  placedAtIso: string;
};

/** The scheduled maximums section: its rows, or why there are none to show. */
export type LotScheduledMaximumsState =
  | { kind: "ok"; rows: LotScheduledMaximumRow[] }
  | { kind: "forbidden" }
  | { kind: "error" };

/** The bidder's name or email; "Unknown bidder" (never a raw id) when the account could not be read. */
function bidderLabelFor(bidderId: string, labels: Readonly<Record<string, string>>): string {
  return labels[bidderId] ?? "Unknown bidder";
}

/** Highest maximum first: the one the saleroom will bid for the furthest. */
export function buildScheduledMaximumRows(
  maximums: readonly ScheduledMaximum[],
  bidderLabels: Readonly<Record<string, string>>,
): LotScheduledMaximumRow[] {
  return maximums
    .map((maximum) => ({
      id: maximum.id,
      maxAmount: maximum.maxAmount,
      bidderId: maximum.userId,
      bidderLabel: bidderLabelFor(maximum.userId, bidderLabels),
      placedAtIso: toRequiredIsoString(maximum.placedAt),
    }))
    .sort((a, b) => Number.parseFloat(b.maxAmount) - Number.parseFloat(a.maxAmount));
}

/** Newest first; bids placed at the same moment: higher amount first, then id, so the order never shifts. */
export function compareBidRowsNewestFirst(a: LotBidTableRow, b: LotBidTableRow): number {
  const byTime = Date.parse(b.placedAtIso) - Date.parse(a.placedAtIso);
  if (byTime !== 0) return byTime;
  const byAmount = Number.parseFloat(b.amount) - Number.parseFloat(a.amount);
  if (byAmount !== 0) return byAmount;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function buildLotBidsTableRows(
  bids: readonly Bid[],
  bidderLabels: Readonly<Record<string, string>>,
): LotBidTableRow[] {
  const rows = bids.map((bid) => ({
    id: bid.id,
    amount: bid.amount,
    isWinning: bid.isWinning,
    isAutoBid: bid.isAutoBid,
    maxAutoBidAmount: bid.maxAutoBidAmount,
    autoBidStepAmount: bid.autoBidStepAmount ?? null,
    bidderId: bid.bidderId ?? null,
    bidderLabel: bid.bidderId ? bidderLabelFor(bid.bidderId, bidderLabels) : "—",
    placedAtIso: toRequiredIsoString(bid.createdAt),
  }));
  return rows.sort(compareBidRowsNewestFirst);
}
