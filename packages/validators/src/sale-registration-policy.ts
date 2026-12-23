import { entityRoleCan } from "@auction/domain";
import type { LegalEntityMemberRole } from "@auction/types";
import type { SaleDeliveryMode } from "@auction/types";
import { isSaleroomDeliveryMode, saleModeAllowsBidding } from "./sale-mode-policy.js";

/** Buyer agents must self-register and be approved before bidding on web. */
export function memberRequiresWebSaleRegistration(
  role: LegalEntityMemberRole | undefined | null,
): boolean {
  return role === "buyer_agent";
}

/** @deprecated Use {@link memberRequiresWebSaleRegistration}. */
export function memberRequiresSaleRegistration(
  role: LegalEntityMemberRole | undefined | null,
): boolean {
  return memberRequiresWebSaleRegistration(role);
}

/**
 * Staff in-room check-in lists the memberships that may bid for their legal entity: a person's
 * own profile, and an organisation's owners, admins and buyer agents. Whether a buyer agent is
 * authorised for the sale is checked when they are checked in.
 */
export function memberEligibleForStaffInRoomCheckIn(
  role: LegalEntityMemberRole | undefined | null,
): boolean {
  return role != null && entityRoleCan(role, "entity.bid.place");
}

export function saleAllowsInRoomCheckIn(deliveryMode: SaleDeliveryMode): boolean {
  return isSaleroomDeliveryMode(deliveryMode);
}

/** Enforce sale_registration.bid_limit when an approved registration exists (any role). */
export function shouldEnforceRegistrationBidLimit(hasApprovedRegistration: boolean): boolean {
  return hasApprovedRegistration;
}

/**
 * In-room-only sales (no web bidding) register every bidder online ahead of the day, so identity
 * and paddle are sorted before the room; absentee and telephone bids need both. Sales with web
 * bidding register only buyer agents (private collectors bid once their identity is checked).
 */
export function saleRegistersEveryBidder(deliveryMode: SaleDeliveryMode): boolean {
  return saleAllowsInRoomCheckIn(deliveryMode) && !saleModeAllowsBidding(deliveryMode);
}

/** Whether a member of the entity may register it for a sale of this mode. */
export function memberMayRegisterForSale(
  role: LegalEntityMemberRole | undefined | null,
  deliveryMode: SaleDeliveryMode | undefined,
): boolean {
  if (deliveryMode !== undefined && saleRegistersEveryBidder(deliveryMode)) {
    return memberEligibleForStaffInRoomCheckIn(role);
  }
  return memberRequiresWebSaleRegistration(role);
}
