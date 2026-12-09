import type { LotAuctionType, SaleDeliveryMode } from "@auction/types";
import { ROOM_SALE_HAMMER_ONLY_MESSAGE, saleModeAllowsAuctionType } from "@auction/validators";

/**
 * How a lot-type option shows in a sale of this delivery mode. A type the mode does not allow
 * stays in the list, disabled, with the reason under it, so staff see why it cannot be chosen.
 * Without a sale (a standalone lot) every type is available.
 */
export function lotAuctionTypeAvailability(
  deliveryMode: SaleDeliveryMode | null | undefined,
  type: LotAuctionType,
): { disabled?: true; description?: string } {
  if (!deliveryMode || saleModeAllowsAuctionType(deliveryMode, type)) return {};
  return { disabled: true, description: ROOM_SALE_HAMMER_ONLY_MESSAGE };
}
