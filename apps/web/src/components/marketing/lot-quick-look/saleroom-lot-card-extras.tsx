import type { LotCardExtras } from "@/components/lot-card/lot-card-extras";
import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import { type SaleroomQuickLookBid, saleroomLotQuickLook } from "./saleroom-lot-quick-look";

/** The save heart and quick look label of a sale page lot card. */
export function saleroomLotCardExtras(
  lot: SaleLotCardVM,
  isAuthenticated: boolean,
  bid?: SaleroomQuickLookBid,
): LotCardExtras {
  const quickLook = saleroomLotQuickLook(lot, isAuthenticated, bid);
  return {
    // Watching a lot run on ATG does nothing here: its clock and bids are on LAX Auctions.
    save: lot.cardLine.external ? null : (
      <MarketingWatchlistHeart
        lotId={lot.id}
        lotTitle={lot.title}
        initialWatching={lot.viewerIsWatching}
        isAuthenticated={isAuthenticated}
        loginNextPath={lot.href}
        layout="inline"
        surface="inline"
      />
    ),
    quickLook: <LotCardQuickLook vm={quickLook.vm} options={quickLook.options} />,
  };
}
