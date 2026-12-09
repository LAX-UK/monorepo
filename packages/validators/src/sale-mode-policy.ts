import type { SaleDeliveryMode } from "@auction/types";

/** Single source of truth for what each sale delivery mode permits.
 * * Consumers (validators, services, route guards, UI gates) ask the policy
 * instead of branching on `deliveryMode` strings directly. New modes can be
 * added by extending this map without rewriting bid services, forms, and
 * lifecycle code in multiple places (Open/Closed).
 */
export type SaleModeCapabilities = {
  /** Whether buyers can place bids on lots that belong to a sale of this mode. */
  readonly allowsBidding: boolean;
  /** Whether a stream URL field is meaningful for this mode. */
  readonly allowsStreamUrl: boolean;
  /** Whether onsite-style location fields apply for this mode. */
  readonly allowsLocation: boolean;
  /** Whether lots inside a sale of this mode inherit the sale's
   * start/end window instead of carrying their own schedule.
   */
  readonly inheritsLotTiming: boolean;
  /** Which bid placement channels are meaningful for admin overview UI. */
  readonly bidChannels: SaleBidChannelVisibility;
  /**
   * Whether staff end the sale. Saleroom sales (onsite and hybrid) are run by the clerk: their
   * lots follow the room, online bids are one more channel, and a lot sells only at the clerk's
   * hammer. The clerk closes the room once every lot is done; to finish early staff end the sale,
   * and every lot not hammered by then closes unsold, whatever bids it holds. Online sales end on
   * their own once every lot has closed. Every mode also ends on its own when all lots close.
   */
  readonly endsManually: boolean;
};

export type SaleBidChannelVisibility = {
  /** Web bids (`placedVia` web and similar). */
  readonly online: boolean;
  /** In-room / saleroom clerk bids. */
  readonly room: boolean;
  /** Telephone and absentee operator bids. */
  readonly phone: boolean;
};

/** The mode a sale gets when none is chosen (the column default). */
export const DEFAULT_SALE_DELIVERY_MODE: SaleDeliveryMode = "onsite";

const SALE_MODE_CAPABILITIES: Record<SaleDeliveryMode, SaleModeCapabilities> = {
  online: {
    allowsBidding: true,
    allowsStreamUrl: false,
    allowsLocation: false,
    inheritsLotTiming: false,
    bidChannels: { online: true, room: false, phone: false },
    endsManually: false,
  },
  onsite: {
    allowsBidding: false,
    allowsStreamUrl: true,
    allowsLocation: true,
    inheritsLotTiming: true,
    bidChannels: { online: false, room: true, phone: true },
    endsManually: true,
  },
  hybrid: {
    allowsBidding: true,
    allowsStreamUrl: true,
    allowsLocation: true,
    inheritsLotTiming: true,
    bidChannels: { online: true, room: true, phone: true },
    endsManually: true,
  },
};

export function getSaleModeCapabilities(mode: SaleDeliveryMode): SaleModeCapabilities {
  return SALE_MODE_CAPABILITIES[mode];
}

export function saleModeAllowsBidding(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].allowsBidding;
}

/** Whether staff can end a sale of this mode by hand (saleroom sales: onsite and hybrid). */
export function saleModeEndsManually(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].endsManually;
}

/** Operator/clerk placements (telephone, saleroom, absentee) on legacy onsite sales. */
export function saleModeAllowsOperatorBidding(mode: SaleDeliveryMode): boolean {
  return saleModeAllowsBidding(mode) || mode === "onsite";
}

export function saleModeAllowsStreamUrl(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].allowsStreamUrl;
}

export function saleModeAllowsLocation(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].allowsLocation;
}

export function saleModeInheritsLotTiming(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].inheritsLotTiming;
}

/** Bid channels shown in sale overview and similar admin breakdowns. */
export function saleModeBidChannels(mode: SaleDeliveryMode): SaleBidChannelVisibility {
  return SALE_MODE_CAPABILITIES[mode].bidChannels;
}

/** Modes that support live saleroom session, paddle check-in, and telephone bookings. */
export function isSaleroomDeliveryMode(mode: SaleDeliveryMode): boolean {
  return mode === "onsite" || mode === "hybrid";
}

type SaleroomOnlineBidGatePick = {
  deliveryMode: SaleDeliveryMode;
  allowOnlineBidsBeforeGoLive?: boolean | undefined;
};

/** Hybrid sales gated behind clerk Go Live + on-block lot (default). */
export function isSaleroomGatedForOnlineBids(sale: SaleroomOnlineBidGatePick): boolean {
  return sale.deliveryMode === "hybrid" && !sale.allowOnlineBidsBeforeGoLive;
}
