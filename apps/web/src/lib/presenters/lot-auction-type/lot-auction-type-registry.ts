import type { LotAuctionType } from "@auction/types";
import type { StatusBadgeTone } from "@auction/ui/lax/status-badge";
import { Gavel, Lock, type LucideIcon, Tag, TrendingDown } from "lucide-react";

/**
 * Lot auction type → staff label, tone and kind icon. A type is a kind, not a state, so every
 * type shares one calm tone and is told apart by its icon (passed to `StatusBadge` as `icon`).
 */
export type LotAuctionTypePresentation = {
  label: string;
  tone: StatusBadgeTone;
  icon: LucideIcon;
};

export const LOT_AUCTION_TYPE_REGISTRY: Record<LotAuctionType, LotAuctionTypePresentation> = {
  english: { label: "English", tone: "neutral", icon: Gavel },
  dutch: { label: "Dutch", tone: "neutral", icon: TrendingDown },
  sealed: { label: "Sealed bid", tone: "neutral", icon: Lock },
  buy_it_now: { label: "Buy it now", tone: "neutral", icon: Tag },
};

export function lotAuctionTypeLabel(auctionType: LotAuctionType): string {
  return LOT_AUCTION_TYPE_REGISTRY[auctionType].label;
}
