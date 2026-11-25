import "server-only";

import { loadAdminLotDetail } from "@/lib/admin/load-lot-detail";
import { type BidStanding, bidStandings } from "@/lib/admin/reoffer/bid-standing";
import { getLotReofferBundle } from "@/lib/data/http/admin-reoffers.server";
import { getAdminUsersByIds } from "@/lib/data/http/admin.server";
import { getServerLotScheduledMaximums } from "@/lib/data/http/lot-scheduled-maximums.server";
import { getServerLotBids } from "@/lib/data/http/lots.server";
import {
  type LotBidTableRow,
  type LotScheduledMaximumsState,
  buildLotBidsTableRows,
  buildScheduledMaximumRows,
} from "@/lib/data/view-models/lot-bids-tab.vm";

export type LotBidsPageModel = {
  lotId: string;
  rows: LotBidTableRow[];
  capped: boolean;
  /** Maximums left before the lot opened, waiting to be bid for the bidder. */
  scheduledMaximums: LotScheduledMaximumsState;
  /** Bids an offer or the buyer default changed, by bid id. */
  standings: Record<string, BidStanding>;
};

/** The lookup takes a bounded number of ids per call; one failed batch must not hide the other names. */
const LOOKUP_BATCH = 50;

async function lookupBidders(ids: readonly string[]) {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += LOOKUP_BATCH) batches.push(ids.slice(i, i + LOOKUP_BATCH));
  const results = await Promise.all(
    batches.map((batch) => getAdminUsersByIds(batch).catch(() => [])),
  );
  return results.flat();
}

/** Data/composition boundary for `/admin/lots/[id]/bids`. */
export async function loadAdminLotBidsPage(lotId: string): Promise<LotBidsPageModel> {
  await loadAdminLotDetail(lotId);
  const [bids, maximums, reoffers] = await Promise.all([
    getServerLotBids(lotId, 100).catch(() => []),
    getServerLotScheduledMaximums(lotId),
    getLotReofferBundle(lotId),
  ]);
  const bidderIds = [
    ...new Set([
      ...bids
        .map((bid) => bid.bidderId)
        .filter((bidderId): bidderId is string => Boolean(bidderId)),
      ...(maximums.kind === "ok" ? maximums.rows.map((maximum) => maximum.userId) : []),
    ]),
  ];
  const bidders = await lookupBidders(bidderIds);
  const bidderLabels = Object.fromEntries(
    bidders
      .map((user) => [user.id, user.name || user.email] as const)
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
  );

  return {
    lotId,
    rows: buildLotBidsTableRows(bids, bidderLabels),
    capped: bids.length >= 100,
    scheduledMaximums:
      maximums.kind === "ok"
        ? { kind: "ok", rows: buildScheduledMaximumRows(maximums.rows, bidderLabels) }
        : maximums,
    standings: bidStandings(
      reoffers,
      bids.map((bid) => ({ id: bid.id, bidderId: bid.bidderId ?? null, amount: bid.amount })),
    ),
  };
}
