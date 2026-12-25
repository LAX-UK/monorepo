import { type BidAmountDecision, parseMoneyToMinorUnits } from "@auction/domain";
import type { LargeBidConfirmationRejection } from "./large-bid-confirmation.tokens.js";

/**
 * The decisions of the bid amount guard, with no I/O. `decideBidAmount` and `effectiveCeiling`
 * (in `@auction/domain`) hold the rules; this says what to DO with their answer for a placement:
 * refuse, cap, ask for a confirmation, accept one, or only count it. The guard applies the answer.
 */

/** `shadow` counts what would have been asked and refuses nothing; `enforce` asks. */
export type LargeBidConfirmMode = "shadow" | "enforce";

export type CeilingDecision = Extract<
  BidAmountDecision,
  { kind: "above_ceiling" | "lot_at_ceiling" }
>;
export type LargeDecision = Extract<BidAmountDecision, { kind: "large" }>;

export type CeilingAction =
  | { type: "proceed" }
  | { type: "refuse"; decision: CeilingDecision }
  /** An absentee maximum above the ceiling at replay: bid up to the ceiling instead. */
  | { type: "cap_maximum"; ceiling: string };

/**
 * Stage one: the ceiling. It has no way past it. The one exception is an absentee maximum
 * replayed when its lot opens: the bidder is not there to change it, so it is capped at the
 * ceiling. A lot whose next bid is already above the ceiling takes no bid at all, replay or not.
 */
export function decideCeilingStage(
  decision: BidAmountDecision,
  options: { absenteeReplay: boolean },
): CeilingAction {
  if (decision.kind === "lot_at_ceiling") return { type: "refuse", decision };
  if (decision.kind === "above_ceiling") {
    return options.absenteeReplay
      ? { type: "cap_maximum", ceiling: decision.ceiling }
      : { type: "refuse", decision };
  }
  return { type: "proceed" };
}

/** What the request carries for a large amount, once the token has been checked. */
export type ConfirmationEvidence =
  | { kind: "none" }
  | { kind: "valid"; tokenId: string }
  | { kind: "invalid"; reason: LargeBidConfirmationRejection };

export type ConfirmAction =
  | { type: "proceed" }
  /** Ask the bidder to confirm. `rejected` is why a token they sent was not accepted, if they sent one. */
  | {
      type: "require_confirmation";
      large: LargeDecision;
      rejected: LargeBidConfirmationRejection | null;
    }
  /** A valid token: let it through and record the token as used. */
  | { type: "accept_confirmation"; large: LargeDecision; tokenId: string }
  /** Shadow mode: count what would have been asked, and let it through. */
  | { type: "shadow_would_confirm"; large: LargeDecision };

/** What the confirmation stage reads of the lot. */
export type ConfirmLot = {
  auctionType: string;
  buyNowPrice: string | null | undefined;
};

/** A Dutch lot, or a buy-it-now lot taken at exactly its buy-now price, takes no confirmation. */
export function isConfirmExempt(lot: ConfirmLot, committed: string): boolean {
  if (lot.auctionType === "dutch") return true;
  const buyNow = lot.buyNowPrice?.trim();
  return (
    lot.auctionType === "buy_it_now" &&
    !!buyNow &&
    parseMoneyToMinorUnits(committed) === parseMoneyToMinorUnits(buyNow)
  );
}

/**
 * Stage two: the large-bid confirmation.
 *
 * - An amount that is not large needs nothing, and a token sent with it is ignored (the reference
 *   may have moved since the server asked).
 * - A Dutch lot has no confirmation: the amount is the price as it stands.
 * - Buy-it-now at the buy-now price is never asked to confirm: the price is set by the seller.
 * - An absentee maximum replayed at opening was confirmed when it was booked and is never asked
 *   again.
 * - In shadow mode nothing is asked, whatever the request carries.
 */
export function decideConfirmStage(input: {
  decision: BidAmountDecision;
  mode: LargeBidConfirmMode;
  evidence: ConfirmationEvidence;
  absenteeReplay: boolean;
  lot: ConfirmLot;
  /** What the placement commits the bidder to, as a money string. */
  committed: string;
}): ConfirmAction {
  const { decision } = input;
  if (
    decision.kind !== "large" ||
    input.absenteeReplay ||
    isConfirmExempt(input.lot, input.committed)
  )
    return { type: "proceed" };
  if (input.mode === "shadow") return { type: "shadow_would_confirm", large: decision };
  switch (input.evidence.kind) {
    case "valid":
      return { type: "accept_confirmation", large: decision, tokenId: input.evidence.tokenId };
    case "invalid":
      return { type: "require_confirmation", large: decision, rejected: input.evidence.reason };
    default:
      return { type: "require_confirmation", large: decision, rejected: null };
  }
}

/** The outcomes counted under `auction_api_bid_amount_guard_total`. */
export type BidAmountGuardOutcome =
  | "confirm_required"
  | "confirmed"
  | "confirm_invalid"
  | "refused_ceiling"
  | "capped_ceiling"
  | "shadow_would_confirm";
