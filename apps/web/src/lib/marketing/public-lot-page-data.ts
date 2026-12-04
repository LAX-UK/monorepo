import "server-only";

import { fetchRegistryArtistById } from "@/lib/data/http/artist-profile-public";
import {
  getPublicLotById,
  getPublicLotDocuments,
  getPublicLotList,
  getPublicLotWatchCount,
  getPublicSaleWithLots,
} from "@/lib/data/http/public-catalogue.server";
import { getServerSaleroomStatus } from "@/lib/data/http/saleroom-status.server";
import { getServerPublicUserReader } from "@/lib/data/http/users-public.reader";
import { saleHasRoomFeed } from "@/lib/lot-page/lot-page-route";
import type { LotPageSecondaryData, LotPageShellData } from "@/lib/marketing/lot-page-data.service";

/*
 * The lot page's reads as everyone gets them (CO-7): no session, no cookies, each read tagged
 * with the lot or its sale so a change drops it. The personal half (watchlist, KYC, accounts,
 * registrations, the condition report request, telephone booking) is left empty here and comes
 * from `GET /api/lots/:id/me` in the browser.
 */

export const SIGNED_OUT_LOT_SECONDARY: Omit<LotPageSecondaryData, "initialSaleroomStatus"> = {
  actingCtx: { acting: null, memberships: [], impersonation: null, needsRestore: false },
  mySaleRegs: [],
  buyerConditionReportRequest: null,
  telephoneBookingForOnsite: null,
  orgModuleEnabled: false,
  bidAuthority: null,
};

export async function loadPublicLotShell(
  lotId: string,
  readLot: (id: string) => Promise<LotPageShellData["auction"] | null> = getPublicLotById,
): Promise<LotPageShellData | null> {
  const [auction, publicReader] = await Promise.all([readLot(lotId), getServerPublicUserReader()]);
  if (!auction) return null;

  const sellerLookupId = auction.sellerId ?? auction.sellerLegalEntityId ?? "";
  // No bids are read here: the page carries no live bid state (CO-7); the browser reads it live.
  const [seller, catalogArtist, relatedRaw, saleBundle, lotDocuments, watcherCount] =
    await Promise.all([
      sellerLookupId
        ? publicReader.getById(sellerLookupId).catch(() => null)
        : Promise.resolve(null),
      auction.artistId
        ? fetchRegistryArtistById(auction.artistId).catch(() => null)
        : Promise.resolve(null),
      // A public lot names no seller, so there is no seller's other work to list: only a seller
      // reading their own lot has one.
      sellerLookupId
        ? getPublicLotList({
            sellerId: sellerLookupId,
            limit: 12,
            status: "active",
            sort: "endingAsc",
          }).catch(() => [])
        : Promise.resolve([]),
      auction.saleId
        ? getPublicSaleWithLots(auction.saleId).catch(() => null)
        : Promise.resolve(null),
      getPublicLotDocuments(lotId).catch(() => []),
      getPublicLotWatchCount(lotId).catch(() => 0),
    ]);

  return {
    auction,
    session: null,
    seller,
    catalogArtist,
    relatedRaw,
    watchlist: [],
    saleBundle,
    kycSummary: null,
    kycUnavailable: false,
    lotDocuments,
    watcherCount,
  };
}

/** Only the room's state, which is the same for everyone (and read again live in the browser). */
export async function loadPublicLotSecondary(
  shell: LotPageShellData,
): Promise<LotPageSecondaryData> {
  const initialSaleroomStatus =
    saleHasRoomFeed(shell.saleBundle?.sale?.deliveryMode) && shell.auction.saleId
      ? await getServerSaleroomStatus(shell.auction.saleId)
      : { status: "none" as const, currentLotId: null };
  return { ...SIGNED_OUT_LOT_SECONDARY, initialSaleroomStatus };
}
