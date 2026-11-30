import type { BidHistoryEntry } from "@/components/sections/artwork/bid-history";
import { mapBidToHistoryEntry } from "@/lib/bid/map-bid-to-history-entry";
import { parseBidRow } from "@/lib/data/http/bid-row";
import { browserApiBase, browserFetch, getBrowserHcLive } from "@/lib/data/http/hc-browser";

export type LotBidHistoryRow = {
  id: string;
  amount: string;
  createdAt: string;
  placedByUserId: string | null;
  bidderRef?: string;
  /** Last two digits of the bidder's sale paddle; absent when they hold none. */
  paddleEnding?: string | null;
};

/** Full bid rows for dashboard drawer (includes ownership fields). */
export async function fetchLotBidHistoryRows(
  lotId: string,
  limit = 200,
): Promise<LotBidHistoryRow[] | null> {
  try {
    const res = await browserFetch(
      `${browserApiBase()}/lots/${encodeURIComponent(lotId)}/bids?limit=${limit}`,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { data: LotBidHistoryRow[] };
    return body.data;
  } catch {
    return null;
  }
}

/** Refetch public bid history after websocket reconnect (stale feed guard). */
export async function fetchLotBidHistory(
  lotId: string,
  limit = 30,
): Promise<BidHistoryEntry[] | null> {
  try {
    // No-store: a live read (CO-7).
    const res = await getBrowserHcLive().lots[":id"].bids.$get({
      param: { id: lotId },
      query: { limit: String(limit) },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data: unknown[] };
    return body.data.map((row) => mapBidToHistoryEntry(parseBidRow(row)));
  } catch {
    return null;
  }
}
