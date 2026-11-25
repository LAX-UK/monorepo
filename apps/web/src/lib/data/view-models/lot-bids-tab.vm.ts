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

function bidderLabelFor(bidderId: string, labels: Readonly<Record<string, string>>): string {
  return labels[bidderId] ?? `${bidderId.slice(0, 8)}…`;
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

export function buildLotBidsTableRows(
  bids: readonly Bid[],
  bidderLabels: Readonly<Record<string, string>>,
): LotBidTableRow[] {
  return bids.map((bid) => ({
    id: bid.id,
    amount: bid.amount,
    isWinning: bid.isWinning,
    isAutoBid: bid.isAutoBid,
    maxAutoBidAmount: bid.maxAutoBidAmount,
    autoBidStepAmount: bid.autoBidStepAmount ?? null,
    bidderId: bid.bidderId ?? null,
    bidderLabel: bid.bidderId
      ? (bidderLabels[bid.bidderId] ?? `${bid.bidderId.slice(0, 8)}…`)
      : "—",
    placedAtIso: toRequiredIsoString(bid.createdAt),
  }));
}
