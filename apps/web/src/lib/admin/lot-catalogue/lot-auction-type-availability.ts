import type { LotAuctionType, SaleDeliveryMode } from "@auction/types";
import {
  ROOM_SALE_HAMMER_ONLY_MESSAGE,
  saleModeAllowsAuctionType,
  saleModeRestrictsAuctionTypes,
} from "@auction/validators";

/**
 * Whether a lot-type option is disabled in a sale of this delivery mode. A type the mode does not
 * allow stays in the list, disabled. `keep` is the type the lot is saved with: it stays
 * selectable, because only changing to a refused type is blocked. Without a sale every type is
 * available.
 */
export function lotAuctionTypeAvailability(
  deliveryMode: SaleDeliveryMode | null | undefined,
  type: LotAuctionType,
  keep?: LotAuctionType | null,
): { disabled?: true } {
  if (!deliveryMode || type === keep || saleModeAllowsAuctionType(deliveryMode, type)) return {};
  return { disabled: true };
}

/** The reason some lot types are unavailable, shown once for the field, or null when none are. */
export function lotAuctionTypeRestrictionReason(
  deliveryMode: SaleDeliveryMode | null | undefined,
): string | null {
  return deliveryMode && saleModeRestrictsAuctionTypes(deliveryMode)
    ? ROOM_SALE_HAMMER_ONLY_MESSAGE
    : null;
}
