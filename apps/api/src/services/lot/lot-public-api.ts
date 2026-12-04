import {
  bidderRefForBid,
  publicBidForViewer,
  resolvePaddleEndings,
} from "@auction/bidding-runtime";
import { type PublicBidHistory, toPublicBidHistory } from "@auction/domain";
import type { ListLotsFilter } from "@auction/persistence/interfaces";
import type { Lot, PublicLotView, StaffRoles, UserRole } from "@auction/types";
import { roleHasCapability } from "@auction/types";
import { resolvePublicLotListFilter, viewerCanSeeNonPublicCatalog } from "@auction/validators";
import { bidderDisplayNames } from "../../lib/bidder-display-names.js";
import { maskLotForPublicView } from "../../lib/lot-public-view.js";
import { presentLotsImages } from "../../lib/media-presenters.js";
import { presentLotsForPublic } from "../../lib/public-lot-result.js";
import { withInRoomOnlyLots } from "../sale-room-mode.js";
import { withAtgLotStates } from "../sale-selling-platform.js";
import { clampLotBidsLimitQuery } from "./lot-read.js";
import type {
  ListBidsForPublicApiResult,
  LotBidPublicApiRow,
  LotServiceDeps,
} from "./lot-types.js";

export async function listLotsForPublicApi(
  deps: LotServiceDeps,
  filter: ListLotsFilter,
  viewerRole: string | undefined,
  viewerStaffRoles?: StaffRoles | undefined,
): Promise<{ data: (Lot | PublicLotView)[] }> {
  const viewerCanSeeNonPublic = viewerCanSeeNonPublicCatalog(viewerRole, viewerStaffRoles);
  const resolved = resolvePublicLotListFilter({
    status: filter.status,
    statuses: filter.statuses,
    viewerCanSeeNonPublic,
  });
  // Listing a buyer's lots by their id would tell anyone what that person bought: staff only.
  const { winnerId, ...unscoped } = filter;
  const queryFilter: ListLotsFilter = {
    ...(viewerCanSeeNonPublic ? filter : unscoped),
    ...(resolved.statuses !== undefined
      ? { statuses: resolved.statuses, status: undefined }
      : resolved.status !== undefined
        ? { status: resolved.status, statuses: undefined }
        : {}),
    ...(!viewerCanSeeNonPublic ? { requirePublicParentSale: true } : {}),
  };

  if (!viewerCanSeeNonPublic && !deps.saleRepo && process.env.NODE_ENV !== "test") {
    console.warn(
      "[listLotsForPublicApi] saleRepo unavailable; requirePublicParentSale relies on SQL only",
    );
  }

  const listed = await deps.lotRepo.list(queryFilter);
  // A list of one sale is drawn under that sale, which already knows how it sells: only
  // sale-less lists (search, home, artists) need each lot told, and cost the extra read.
  const rows = await withInRoomOnlyLots(
    filter.saleId ? null : deps.saleRepo,
    await withAtgLotStates(
      // Staff read the same ATG tags as everyone: LAX holds no price for these lots.
      deps.saleChannelReader,
      // Staff see the real buyer and price; everyone else sees an open result as "ended", and no buyer or seller.
      viewerCanSeeNonPublic ? listed : await presentLotsForPublic(deps.publicLotResults, listed),
    ),
  );

  const resolveImages = filter.resolveImages !== false;
  const presented = resolveImages
    ? await presentLotsImages(deps.catalogueMediaUrlResolver, rows, deps.mediaAssetEnricher)
    : rows;
  return {
    data: presented.map((lotRow) => maskLotForPublicView(lotRow, viewerRole, viewerStaffRoles)),
  };
}

export async function listBidsForPublicApi(
  deps: LotServiceDeps,
  input: {
    lotId: string;
    viewerRole: UserRole;
    viewerStaffRoles?: StaffRoles | undefined;
    viewerId: string | undefined;
    limitQuery: string | undefined;
  },
): Promise<ListBidsForPublicApiResult> {
  const { lotId, viewerRole, viewerStaffRoles, viewerId, limitQuery } = input;
  const vStaff = viewerStaffRoles;
  const lot = await deps.lotRepo.findById(lotId);
  if (!lot) {
    return { kind: "not_found" };
  }
  if (
    (lot.auctionType === "sealed" && lot.status === "active") ||
    HISTORY_HIDDEN_STATUSES.has(lot.status) ||
    (await resultStillOpen(deps, lot.id))
  ) {
    if (!roleHasCapability(viewerRole, "auction.manage", vStaff)) {
      return { kind: "ok", data: [] };
    }
  }
  const limit = clampLotBidsLimitQuery(limitQuery);
  const bids = await deps.bids.listForLot(lotId, limit);
  const canSeeBidderIds = roleHasCapability(viewerRole, "auction.manage", vStaff);
  const paddles = await resolvePaddleEndings(deps.bidderPaddles, paddleSaleId(lot), bids);
  const names = canSeeBidderIds
    ? await bidderDisplayNames(
        deps.bidderIdentities,
        bids.map((bid) => bid.placedByUserId),
      )
    : null;
  const data: LotBidPublicApiRow[] = bids.map((bid) => {
    const paddleEnding = paddles.forBid(bid);
    if (names) {
      return {
        ...bid,
        bidderRef: bidderRefForBid(bid),
        paddleEnding,
        placedByUserId: bid.placedByUserId ?? null,
        bidderName: (bid.placedByUserId && names.get(bid.placedByUserId)) || null,
      };
    }
    // Everyone else reads the one public projection of a bid; only their own carries their maximum.
    return publicBidForViewer(bid, { userId: viewerId }, paddleEnding);
  });
  return { kind: "ok", data };
}

/**
 * A lot whose winner did not pay and that is being offered on. Its highest bid is the first buyer's
 * price, so the public reads no bids of it until the result is final.
 */
async function resultStillOpen(deps: LotServiceDeps, lotId: string): Promise<boolean> {
  const pending = await deps.publicLotResults?.pendingAmong([lotId]);
  return pending?.has(lotId) === true;
}

/** Withdrawn lots keep their page but not their history. */
const HISTORY_HIDDEN_STATUSES: ReadonlySet<Lot["status"]> = new Set(["voided", "cancelled"]);

/** A sealed lot never names a bidder, open or closed, so it has no paddles to look up. */
function paddleSaleId(lot: Lot): string | null {
  return lot.auctionType === "sealed" ? null : lot.saleId;
}

const EMPTY_PUBLIC_HISTORY: PublicBidHistory = { entries: [], total: 0 };

/**
 * The bids on a lot as the public sees them: amount, channel and time, newest first, with "you"
 * marked for the viewer and a total count. A bidder is told apart only by the last two digits of
 * their sale paddle; no name, account or full paddle ever leaves here, and a sealed lot shows
 * nothing while it is open and no paddle after it closes.
 */
export async function listPublicBidHistory(
  deps: LotServiceDeps,
  input: { lotId: string; viewerId: string | undefined; limitQuery: string | undefined },
): Promise<{ kind: "ok"; data: PublicBidHistory } | { kind: "not_found" }> {
  const lot = await deps.lotRepo.findById(input.lotId);
  if (!lot) return { kind: "not_found" };
  if (HISTORY_HIDDEN_STATUSES.has(lot.status)) return { kind: "ok", data: EMPTY_PUBLIC_HISTORY };
  if (
    (lot.auctionType === "sealed" && lot.status === "active") ||
    (await resultStillOpen(deps, lot.id))
  ) {
    return { kind: "ok", data: EMPTY_PUBLIC_HISTORY };
  }
  const limit = clampLotBidsLimitQuery(input.limitQuery);
  const [bids, total] = await Promise.all([
    deps.bids.listForLot(input.lotId, limit),
    deps.bids.countForLot(input.lotId),
  ]);
  const paddles = await resolvePaddleEndings(deps.bidderPaddles, paddleSaleId(lot), bids);
  const rows = bids.map((bid) => ({
    amount: bid.amount,
    paddleEnding: paddles.forBid(bid),
    placedVia: bid.placedVia ?? null,
    createdAt: bid.createdAt,
    placedByViewer: Boolean(input.viewerId && bid.placedByUserId === input.viewerId),
  }));
  return { kind: "ok", data: toPublicBidHistory(rows, total) };
}

export async function countWatchersForPublicApi(
  deps: LotServiceDeps,
  lotId: string,
): Promise<{ kind: "ok"; count: number } | { kind: "not_found" }> {
  const lot = await deps.lotRepo.findById(lotId);
  if (!lot) {
    return { kind: "not_found" };
  }
  const count = await deps.watchlist.countForLot(lotId);
  return { kind: "ok", count };
}
