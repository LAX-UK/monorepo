import type { LotAuctionType, SaleDeliveryMode } from "@auction/types";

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
   * lots follow the room, online bids are one more channel, and a lot sells at the hammer. Staff
   * end them when the room is done; lots not hammered by then close unsold. Online sales end on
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

/** Auction types that only work as a timed, per-lot format and so cannot run in a room. */
const HAMMER_ONLY_EXCLUDED_AUCTION_TYPES: readonly LotAuctionType[] = ["buy_it_now", "dutch"];

export const ROOM_SALE_HAMMER_ONLY_MESSAGE =
  "Buy now and Dutch lots can't be used in an onsite or hybrid sale. Lots there sell at the hammer.";

/** Whether sales of this mode refuse some lot types at all (onsite and hybrid sell at the hammer). */
export function saleModeRestrictsAuctionTypes(mode: SaleDeliveryMode): boolean {
  return SALE_MODE_CAPABILITIES[mode].endsManually;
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
