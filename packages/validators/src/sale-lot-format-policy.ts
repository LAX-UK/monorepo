import type { LotAuctionType, SaleDeliveryMode } from "@auction/types";
import { saleModeEndsManually } from "./sale-mode-policy.js";

/** Staff-side rules for which lot formats a sale of each delivery mode accepts. Kept apart from the delivery-mode policy, which public pages import. */

/** Auction types that only work as a timed, per-lot format and so cannot run in a room. */
const HAMMER_ONLY_EXCLUDED_AUCTION_TYPES: readonly LotAuctionType[] = ["buy_it_now", "dutch"];

export const ROOM_SALE_HAMMER_ONLY_MESSAGE =
  "Buy now and Dutch lots can't be used in an onsite or hybrid sale. Lots there sell at the hammer.";

/** Whether sales of this mode refuse some lot types at all (onsite and hybrid sell at the hammer). */
export function saleModeRestrictsAuctionTypes(mode: SaleDeliveryMode): boolean {
  return saleModeEndsManually(mode);
}

/** Whether a lot of this auction type may belong to a sale of this mode. Onsite and hybrid sales sell at the hammer only. */
export function saleModeAllowsAuctionType(
  mode: SaleDeliveryMode,
  auctionType: LotAuctionType,
): boolean {
  return !(
    saleModeRestrictsAuctionTypes(mode) && HAMMER_ONLY_EXCLUDED_AUCTION_TYPES.includes(auctionType)
  );
}

/** The field error for a new lot of this type in a sale of this mode, or null when it is allowed. */
export function saleModeAuctionTypeViolation(
  mode: SaleDeliveryMode,
  auctionType: LotAuctionType,
): string | null {
  return saleModeAllowsAuctionType(mode, auctionType) ? null : ROOM_SALE_HAMMER_ONLY_MESSAGE;
}

export type LotFormatPlacement = { auctionType: LotAuctionType; saleId: string | null };

/**
 * The error for a lot's auction type in a sale of this mode, or null when it is fine. Only a
 * change is checked: a new lot, or one whose type or sale differs from `before`. A lot that is
 * already in the sale with that type can still be edited otherwise.
 */
export function lotFormatChangeViolation(opts: {
  mode: SaleDeliveryMode;
  before: LotFormatPlacement | null;
  next: LotFormatPlacement;
}): string | null {
  const { mode, before, next } = opts;
  if (saleModeAllowsAuctionType(mode, next.auctionType)) return null;
  const unchanged =
    before !== null && before.auctionType === next.auctionType && before.saleId === next.saleId;
  return unchanged ? null : ROOM_SALE_HAMMER_ONLY_MESSAGE;
}

/** The error for switching a sale to this mode while it holds lots the mode does not allow, or null when none. */
export function saleModeChangeViolation(
  mode: SaleDeliveryMode,
  lots: ReadonlyArray<{ auctionType: LotAuctionType }>,
): string | null {
  const blocking = lots.filter((l) => !saleModeAllowsAuctionType(mode, l.auctionType)).length;
  if (blocking === 0) return null;
  const which =
    blocking === 1 ? "1 lot is Buy now or Dutch" : `${blocking} lots are Buy now or Dutch`;
  return `${which}. Onsite and hybrid sales sell at the hammer, so change ${blocking === 1 ? "that lot" : "those lots"} to English or sealed first.`;
}
