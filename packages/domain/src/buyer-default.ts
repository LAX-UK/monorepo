import type { LotStatus, PaymentStatus } from "@auction/types";
import { canTransition } from "./lot-transitions.js";
import { parseMoneyToMinorUnits } from "./money-compare.js";
import { type BidderAccountState, selectNextBidder } from "./reoffer-next-bidder.js";

/** Where the lot goes once the buyer's sale is cancelled. */
export const BUYER_DEFAULT_OUTCOMES = ["returned_to_inventory", "offered_to_underbidder"] as const;
export type BuyerDefaultOutcome = (typeof BUYER_DEFAULT_OUTCOMES)[number];

/** The bidder who would be next in line: the highest bid from someone other than the buyer. */
export type Underbidder = {
  userId: string;
  legalEntityId: string;
  amount: string;
  accountState?: BidderAccountState;
};

export type BuyerDefaultFacts = {
  lotStatus: LotStatus;
  winnerId: string | null;
  /** The invoice for the won lot (latest row), or `null` while none is raised. */
  payment: {
    status: PaymentStatus;
    /**
     * Whether any money has been received on the payment: a charge is recorded or a bank
     * transfer has delivered some of it (`invoiceHoldsMoney`). Decides whether a payment held
     * for checks can still be cancelled.
     */
    moneyReceived: boolean;
  } | null;
  fulfilmentStatus: string | null;
  hasOpenDispute: boolean;
  underbidder?: Underbidder | null;
};

export type BuyerDefaultBlockCode =
  | "not_ended"
  | "no_winner"
  | "payment_in_progress"
  | "held_for_checks"
  | "open_dispute"
  | "delivery_started"
  | "already_cancelled"
  | "no_underbidder";

export type BuyerDefaultBlock = { code: BuyerDefaultBlockCode; message: string };

const SETTLING: readonly PaymentStatus[] = ["authorized", "captured", "refunded"];

/** Whether money has moved or is moving on the payment: it can no longer be cancelled by a default. */
export function paymentIsSettling(status: PaymentStatus): boolean {
  return SETTLING.includes(status);
}

/**
 * Whether the payment is paid, being paid, or held by LAX for checks with the money taken. A
 * lot with such a payment is never re-awarded to someone else.
 */
export function paymentIsPaidOrBeingPaid(status: PaymentStatus): boolean {
  return paymentIsSettling(status) || status === "requires_manual_review";
}

/**
 * Whether a default would cancel a payment LAX is holding for checks that has taken no money. The
 * one rule behind both the refusal in `buyerDefaultBlock` and the note staff see before they
 * record a default, so the two cannot disagree.
 */
export function buyerDefaultCancelsHeldPayment(
  payment: BuyerDefaultFacts["payment"] | undefined,
): boolean {
  return payment?.status === "requires_manual_review" && !payment.moneyReceived;
}

const DELIVERY_NOT_STARTED: readonly (string | null)[] = [null, "awaiting_payment"];

/**
 * Why a buyer default cannot be recorded for this lot, or `null` when it can. A default cancels
 * an unpaid sale: it never applies once money has moved or once delivery has begun. LAX's hold
 * for checks protects money already received, so a held payment blocks a default only when
 * money has been received on it; an unpaid held sale can still be cancelled.
 */
export function buyerDefaultBlock(
  facts: BuyerDefaultFacts,
  outcome: BuyerDefaultOutcome,
): BuyerDefaultBlock | null {
  if (!canTransition(facts.lotStatus, "buyer_default")) {
    return {
      code: "not_ended",
      message: "Only a lot that has ended can be marked as a buyer default.",
    };
  }
  if (!facts.winnerId) {
    return { code: "no_winner", message: "This lot has no buyer to mark as defaulted." };
  }
  if (facts.fulfilmentStatus === "cancelled") {
    return { code: "already_cancelled", message: "This sale has already been cancelled." };
  }
  if (
    facts.payment &&
    facts.payment.status === "requires_manual_review" &&
    !buyerDefaultCancelsHeldPayment(facts.payment)
  ) {
    return {
      code: "held_for_checks",
      message:
        "The payment is held for our own checks. Finish the review before marking a default.",
    };
  }
  if (facts.payment && paymentIsSettling(facts.payment.status)) {
    return {
      code: "payment_in_progress",
      message: "The buyer has paid or is paying. Refund the payment instead of marking a default.",
    };
  }
  if (facts.hasOpenDispute) {
    return { code: "open_dispute", message: "A payment dispute is open on this lot." };
  }
  if (!DELIVERY_NOT_STARTED.includes(facts.fulfilmentStatus)) {
    return { code: "delivery_started", message: "Delivery of this lot has already started." };
  }
  if (outcome === "offered_to_underbidder" && !facts.underbidder) {
    return { code: "no_underbidder", message: "No other bidder bid on this lot to offer it to." };
  }
  return null;
}

/**
 * The bidder next in line: the same rule as a re-offer (`selectNextBidder`). Bids from the
 * buyer's account, or from the buyer's person under any account when `buyerUserId` is given, are
 * left out, as are suspended, closed and deletion-pending accounts (an `Underbidder` with no
 * `accountState` is active). Amounts are decimal strings.
 */
export function pickUnderbidder(
  bids: readonly Underbidder[],
  buyerLegalEntityId: string,
  buyerUserId?: string,
): Underbidder | null {
  const placed = bids.map((bid, index) => ({
    userId: bid.userId,
    legalEntityId: bid.legalEntityId,
    amountMinor: Number(parseMoneyToMinorUnits(bid.amount)),
    // Bids arrive in no stated order; the position keeps a tie stable.
    placedAt: new Date(index),
    accountState: bid.accountState ?? "active",
  }));
  const result = selectNextBidder({
    bids: placed,
    defaultingBuyer: { userId: buyerUserId ?? "", legalEntityId: buyerLegalEntityId },
    alreadyOffered: [],
  });
  if (result.kind !== "found") return null;
  const { userId, legalEntityId, amountMinor } = result.bidder;
  return (
    bids.find(
      (bid) =>
        bid.userId === userId &&
        bid.legalEntityId === legalEntityId &&
        Number(parseMoneyToMinorUnits(bid.amount)) === amountMinor,
    ) ?? null
  );
}
