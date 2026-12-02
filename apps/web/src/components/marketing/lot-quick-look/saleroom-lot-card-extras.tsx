import type { LotCardExtras } from "@/components/lot-card/lot-card-extras";
import { LotCardQuickLook } from "@/components/lot-card/lot-card-quick-look";
import { MarketingWatchlistHeart } from "@/components/marketing/watchlist-heart-button";
import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import type { LotCardBidSale, LotCardRegisterStep } from "@/lib/lot-card/lot-card-bid-action";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { lotQuickLookFromSaleLotCard } from "./mappers";

/** What the sale page's lot card knows about bidding, handed to the quick look as the card has it. */
export type SaleroomQuickLookBid = {
  /** The lot's sale, with whether it takes web registrations, as the card's action gets it. */
  sale: LotCardBidSale | null;
  /** The sale hero's register step for this viewer; `null` when they have nothing left to do. */
  registerStep: LotCardRegisterStep | null;
  /** The viewer may take part; when not, the card has no action and neither has the quick look. */
  canParticipate: boolean;
};

/** The save heart and quick look label of a sale page lot card. */
export function saleroomLotCardExtras(
  lot: SaleLotCardVM,
  isAuthenticated: boolean,
  bid?: SaleroomQuickLookBid,
): LotCardExtras {
  const inRoom = bid?.sale != null && !saleAllowsWebBidding(bid.sale.deliveryMode);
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
    quickLook: (
      <LotCardQuickLook
        vm={{ ...lotQuickLookFromSaleLotCard(lot), ...(inRoom ? { inRoom: true as const } : {}) }}
        options={{
          isAuthenticated,
          watchedLotIds: lot.viewerIsWatching ? [lot.id] : [],
          loginNextPath: lot.href,
          ...(bid
            ? {
                bidSale: bid.sale,
                registerStep: bid.registerStep,
                bidOffered: bid.canParticipate,
              }
            : {}),
        }}
      />
    ),
  };
}
