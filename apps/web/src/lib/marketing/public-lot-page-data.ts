import "server-only";

import { fetchRegistryArtistById } from "@/lib/data/http/artist-profile-public";
import {
  getPublicEndingSoonLots,
  getPublicLotById,
  getPublicLotDocuments,
  getPublicLotWatchCount,
  getPublicMoreFromSeller,
  getPublicSaleWithLots,
} from "@/lib/data/http/public-catalogue.server";
import { getServerSaleroomStatus } from "@/lib/data/http/saleroom-status.server";
import { saleHasRoomFeed } from "@/lib/lot-page/lot-page-route";
import { saleHasRailSiblings } from "@/lib/marketing/artwork/view-models/rail";
import type { LotPageSecondaryData, LotPageShellData } from "@/lib/marketing/lot-page-data.service";

/*
 * The lot page's reads as everyone gets them (CO-7): no session, no cookies, each read tagged
 * with the lot or its sale so a change drops it. The personal half (watchlist, KYC, accounts,
 * registrations, the condition report request, telephone booking) is left empty here and comes
 * from `GET /api/lots/:id/me` in the browser.
 */

/** One more than the rail shows, since the lot itself may be among them. */
const ENDING_SOON_READ = 9;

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
  const auction = await readLot(lotId);
  if (!auction) return null;

  // No bids are read here: the page carries no live bid state (CO-7); the browser reads it live.
  // A public lot names no seller, so the seller's other lots are read by this lot's id: the API
  // finds the seller and sends back the lots only, never who they are.
  // The seller read runs in parallel with the others on purpose, and it is cached even when the
  // lot's sale rail wins and its result goes unused: the cache makes that read cheap, while waiting
  // for the sale first would put one more round trip in front of every seller rail.
  const [catalogArtist, saleBundle, lotDocuments, watcherCount, moreFromSeller] = await Promise.all(
    [
      auction.artistId
        ? fetchRegistryArtistById(auction.artistId).catch(() => null)
        : Promise.resolve(null),
      auction.saleId
        ? getPublicSaleWithLots(auction.saleId).catch(() => null)
        : Promise.resolve(null),
      getPublicLotDocuments(lotId).catch(() => []),
      getPublicLotWatchCount(lotId).catch(() => 0),
      getPublicMoreFromSeller(lotId),
    ],
  );

  // The rail prefers the lot's sale, then the seller; the soonest-closing lots are read only when
  // neither has another lot to show.
  const endingSoonRaw =
    saleHasRailSiblings(auction, saleBundle?.lots ?? null) || moreFromSeller.length > 0
      ? []
      : await getPublicEndingSoonLots(ENDING_SOON_READ);

  return {
    auction,
    session: null,
    catalogArtist,
    relatedRaw: moreFromSeller,
    endingSoonRaw,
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
