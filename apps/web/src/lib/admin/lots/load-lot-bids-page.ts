import "server-only";

import { loadAdminLotDetail } from "@/lib/admin/load-lot-detail";
import { type BidStanding, bidStandings } from "@/lib/admin/reoffer/bid-standing";
import { getLotReofferBundle } from "@/lib/data/http/admin-reoffers.server";
import { getServerLotScheduledMaximums } from "@/lib/data/http/lot-scheduled-maximums.server";
import { getServerLotBids } from "@/lib/data/http/lots.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import {
  type LotBidTableRow,
  type LotScheduledMaximumsState,
  buildLotBidsTableRows,
  buildScheduledMaximumRows,
} from "@/lib/data/view-models/lot-bids-tab.vm";
import { canOpenAdminRoute } from "@/lib/navigation/admin-route-access";
import { USERS_DIRECTORY_ACCESS } from "@/lib/navigation/staff-nav-access";

export type LotBidsPageModel = {
  lotId: string;
  rows: LotBidTableRow[];
  capped: boolean;
  /** Maximums left before the lot opened, waiting to be bid for the bidder. */
  scheduledMaximums: LotScheduledMaximumsState;
  /** Bids an offer or the buyer default changed, by bid id. */
  standings: Record<string, BidStanding>;
};

/** The client record is linked only for staff who can open Clients; others see the name as text. */
async function viewerCanOpenClients(): Promise<boolean> {
  const user = await getServerSessionUser();
  return user
    ? canOpenAdminRoute(user.role, user.staffRoles, "/admin/clients", USERS_DIRECTORY_ACCESS)
    : false;
}

/** Data/composition boundary for `/admin/lots/[id]/bids`. */
export async function loadAdminLotBidsPage(lotId: string): Promise<LotBidsPageModel> {
  await loadAdminLotDetail(lotId);
  const [bids, maximums, reoffers, canOpenClients] = await Promise.all([
    getServerLotBids(lotId, 100).catch(() => []),
    getServerLotScheduledMaximums(lotId),
    getLotReofferBundle(lotId),
    viewerCanOpenClients(),
  ]);

  return {
    lotId,
    rows: buildLotBidsTableRows(bids, canOpenClients),
    capped: bids.length >= 100,
    scheduledMaximums:
      maximums.kind === "ok"
        ? { kind: "ok", rows: buildScheduledMaximumRows(maximums.rows, canOpenClients) }
        : maximums,
    standings: bidStandings(
      reoffers,
      bids.map((bid) => ({ id: bid.id, bidderId: bid.bidderId ?? null, amount: bid.amount })),
    ),
  };
}
