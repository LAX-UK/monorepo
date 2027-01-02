import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import type { LotCardBidSale, LotCardBidViewer } from "@/lib/lot-card/lot-card-bid-action";
import { saleAllowsWebBidding } from "@/lib/sale-mode";
import { lotQuickLookFromSaleLotCard } from "./mappers";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

/** What the sale page's lot card knows about bidding, handed to the quick look as the card has it. */
export type SaleroomQuickLookBid = {
  /** The lot's sale, with whether it takes web registrations, as the card's action gets it. */
  sale: LotCardBidSale | null;
  /** The sale page's viewer read; `null` while it is pending, so no action is drawn yet. */
  viewer: LotCardBidViewer;
  /** The viewer may take part; when not, the card has no action and neither has the quick look. */
  canParticipate: boolean;
  /**
   * The person may take part at all (staff may not): decides Watch. Separate from
   * `canParticipate`, which is also false for everyone on a sale run on ATG, as no Bid is here.
   */
  viewerMayTakePart: boolean;
};

export type SaleroomLotQuickLook = {
  vm: LotQuickLookVM;
  options: LotQuickLookOpenOptions;
};

/**
 * The quick look of a sale page lot, and what it is opened with: one source for the grid tile and
 * the list row, so both say the same about in-room lots, the pending viewer read and who may bid.
 */
export function saleroomLotQuickLook(
  lot: SaleLotCardVM,
  isAuthenticated: boolean,
  bid?: SaleroomQuickLookBid,
): SaleroomLotQuickLook {
  const inRoom = bid?.sale != null && !saleAllowsWebBidding(bid.sale.deliveryMode);
  return {
    vm: { ...lotQuickLookFromSaleLotCard(lot), ...(inRoom ? { inRoom: true as const } : {}) },
    options: {
      isAuthenticated,
      watchedLotIds: lot.viewerIsWatching ? [lot.id] : [],
      loginNextPath: lot.href,
      // The sale's catalogue is a list of results (filtered, sorted): closing goes back to it.
      fromResults: true,
      ...(bid ? { bidSale: bid.sale, bidViewer: bid.viewer, bidOffered: bid.canParticipate } : {}),
    },
  };
}
