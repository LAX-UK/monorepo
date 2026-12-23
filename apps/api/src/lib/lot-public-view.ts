import { deriveReserveStatus, hasConfiguredReserve, toWithdrawnLotView } from "@auction/domain";
import {
  type Lot,
  type StaffRoles,
  type WithdrawnLotView,
  normalizeUserRoleOrClient,
  roleHasCapability,
} from "@auction/types";
import type { ReadableAnyLot, ReadablePublicLotView } from "./public-lot-parties.js";
import type { ReadableLot } from "./public-lot-parties.js";

function viewerCanSeeStaffLotPricing(
  role: string | undefined,
  staffRoles?: StaffRoles | undefined,
): boolean {
  const r = normalizeUserRoleOrClient(role);
  const staff = staffRoles;
  return (
    roleHasCapability(r, "auction.manage", staff) || roleHasCapability(r, "catalogue.write", staff)
  );
}

function applySealedBidMask<T extends ReadableLot>(lot: T): T {
  return { ...lot, currentPrice: lot.startingPrice };
}

function toPublicLotView(lot: ReadableLot, reservePriceRef?: string): ReadablePublicLotView {
  const { reservePrice, ...rest } = lot;
  // reservePriceRef lets callers supply the real current price when lot.currentPrice has been
  // masked (e.g. sealed auction displays startingPrice but reserveMet must reflect real bids).
  const status = deriveReserveStatus(reservePriceRef ?? lot.currentPrice, reservePrice);
  return {
    ...rest,
    hasReserve: status.kind !== "none",
    // An open result shows the starting price, so met/not met would be worked out from the wrong
    // figure and could contradict the result once it is final: say nothing until then.
    reserveMet: status.kind === "none" || lot.resultPending ? null : status.kind === "met",
  };
}

/** Hide sealed high bids and reserve amounts from non-staff viewers. */
export function maskLotForPublicView(
  lot: ReadableLot,
  role: string | undefined,
  staffRoles?: StaffRoles | undefined,
): ReadableAnyLot {
  const canManage = viewerCanSeeStaffLotPricing(role, staffRoles);
  // Preserve the real current price before any sealed-bid masking so reserveMet stays accurate.
  const realCurrentPrice = lot.currentPrice;
  let masked = lot;

  if (lot.auctionType === "sealed" && lot.status === "active" && !canManage) {
    masked = applySealedBidMask(lot);
  }

  if (canManage) {
    return masked;
  }

  return toPublicLotView(masked, realCurrentPrice);
}

/**
 * A catalogue row for a non-staff reader: a withdrawn lot is reduced to its identity (no price,
 * history or actions); every other lot is returned as it is.
 */
export function presentCatalogueRowForPublic<T extends ReadableLot>(lot: T): T | WithdrawnLotView {
  return lot.status === "cancelled" ? toWithdrawnLotView(lot) : lot;
}

/**
 * A catalogue row as a public or bidder read returns it. A withdrawn lot is reduced to its
 * identity; every other lot goes through `maskLotForPublicView`, so a non-staff viewer never
 * receives the reserve amount (only `hasReserve` / `reserveMet`) or an open sealed lot's real
 * price. Staff with `auction.manage` / `catalogue.write` get the lot as stored.
 */
export function presentCatalogueRowForViewer(
  lot: ReadableLot,
  role: string | undefined,
  staffRoles?: StaffRoles | undefined,
): ReadableAnyLot | WithdrawnLotView {
  if (lot.status === "cancelled") return toWithdrawnLotView(lot);
  return maskLotForPublicView(lot, role, staffRoles);
}

/**
 * The price a lot is sorted by in a public or bidder list: the price the public reads. An open
 * sealed lot sorts by its starting price, so the order never ranks its hidden bids.
 */
export function publicSortPrice(
  lot: Pick<Lot, "auctionType" | "status" | "currentPrice" | "startingPrice">,
): string {
  return lot.auctionType === "sealed" && lot.status === "active"
    ? lot.startingPrice
    : lot.currentPrice;
}

/** Always returns a public view (for web SSR when viewer is not staff). */
export function toPublicLotViewFromLot(lot: ReadableLot): ReadablePublicLotView {
  const realCurrentPrice = lot.currentPrice;
  const sealedMasked =
    lot.auctionType === "sealed" && lot.status === "active" ? applySealedBidMask(lot) : lot;
  return toPublicLotView(sealedMasked, realCurrentPrice);
}

export { hasConfiguredReserve };
