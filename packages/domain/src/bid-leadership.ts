import { isOperatorPlacement } from "./operator-placement.js";

/** Who a bid is placed by and for: the signed-in member and the account they bid on behalf of. */
export type BidParty = {
  userId: string | null;
  legalEntityId: string | null;
};

/** How the lot's current leader relates to the account that wants to act on it. */
export type BidLeadership = "none" | "same_account" | "other_account";

type BidPartySource = {
  placedByUserId?: string | null | undefined;
  bidderId?: string | null | undefined;
  buyerLegalEntityId?: string | null | undefined;
};

/** The party behind a bid, or `null` when there is no bid. */
export function bidParty(bid: BidPartySource | null | undefined): BidParty | null {
  if (!bid) return null;
  return {
    userId: bid.placedByUserId ?? bid.bidderId ?? null,
    legalEntityId: bid.buyerLegalEntityId ?? null,
  };
}

/**
 * The same member leads either for the account acting now or for another one. A row with no
 * account recorded (older data) is matched on the member alone.
 */
export function bidLeadership(leader: BidParty | null, actor: BidParty): BidLeadership {
  if (!leader?.userId || !actor.userId || leader.userId !== actor.userId) return "none";
  if (leader.legalEntityId && actor.legalEntityId && leader.legalEntityId !== actor.legalEntityId) {
    return "other_account";
  }
  return "same_account";
}

/** The acting member already holds the lead for the account they are acting as. */
export function isLeadingAs(leader: BidParty | null, actor: BidParty): boolean {
  return bidLeadership(leader, actor) === "same_account";
}

export const LEADING_FOR_OTHER_ACCOUNT_CODE = "leading_for_other_account";
export const LEADING_FOR_OTHER_ACCOUNT_MESSAGE = "You already lead this lot for another account.";

export type LeadingRefusal = { code: string; message: string };

/**
 * Why a self-service bid is refused because its member already leads, or `null` when it may go
 * ahead. Staff-entered placements (telephone, absentee, saleroom) are never refused here.
 */
export function leadingRefusal(
  leader: BidParty | null,
  actor: BidParty,
  placedVia?: string | null,
): LeadingRefusal | null {
  if (isOperatorPlacement(placedVia)) return null;
  const leadership = bidLeadership(leader, actor);
  if (leadership === "same_account") {
    return { code: "already_leading", message: "You are already the highest bidder" };
  }
  if (leadership === "other_account") {
    return { code: LEADING_FOR_OTHER_ACCOUNT_CODE, message: LEADING_FOR_OTHER_ACCOUNT_MESSAGE };
  }
  return null;
}
