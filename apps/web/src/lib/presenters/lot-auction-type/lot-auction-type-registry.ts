import type { LotAuctionType } from "@auction/types";
import { type StatusBadgeTone, defineStatusMap } from "@auction/ui/lax/status-badge";

/** Lot auction type → staff label + kit badge tone. */
export type LotAuctionTypePresentation = {
  label: string;
  tone: StatusBadgeTone;
};

export const LOT_AUCTION_TYPE_REGISTRY: Record<LotAuctionType, LotAuctionTypePresentation> = {
  english: { label: "English", tone: "info" },
  dutch: { label: "Dutch", tone: "warning" },
  sealed: { label: "Sealed bid", tone: "accepted" },
  buy_it_now: { label: "Buy it now", tone: "success" },
};

/** Status map for `MappedStatusBadge` (an unknown type renders humanised, neutral). */
export const presentLotAuctionType = defineStatusMap<LotAuctionType>(LOT_AUCTION_TYPE_REGISTRY);

export function lotAuctionTypeLabel(auctionType: LotAuctionType): string {
  return LOT_AUCTION_TYPE_REGISTRY[auctionType].label;
}
