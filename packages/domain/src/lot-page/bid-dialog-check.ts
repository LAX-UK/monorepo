import { type BidReferenceKind, bidReference, isLargeBidAmount } from "../bid-amount-rules.js";
import type { BidMode } from "./bid-entry.js";

/**
 * The check a bidder is asked to make before an amount far above what the lot is expected to make
 * goes through. It is about one exact amount: changing the amount ends it.
 */
export type LargeBidCheck = {
  /** What is being confirmed, as the server or the dialog measured it. */
  amount: string;
  reference: string;
  referenceKind: BidReferenceKind;
  /** The server's one-use token for this amount; `null` until the server has been asked. */
  token: string | null;
  /** The token the bidder sent was too old or did not match: they look at the amount again. */
  expired: boolean;
};

/**
 * Whether the dialog should ask before sending, mirroring the server's rule so the check shows at
 * once. The server decides: a check it asks for that the dialog did not expect is shown too.
 */
export function largeBidCheckFor(input: {
  amount: string | null;
  nextBid: string;
  startingPrice: string;
  estimateHigh: string | null;
}): LargeBidCheck | null {
  if (input.amount === null) return null;
  const reference = bidReference(input);
  if (!isLargeBidAmount(input.amount, reference.amount)) return null;
  return {
    amount: input.amount,
    reference: reference.amount,
    referenceKind: reference.kind,
    token: null,
    expired: false,
  };
}

/** The check a server answer asks for, read off its details; `null` when they are incomplete. */
export function largeBidCheckFromDetails(
  details: Readonly<Record<string, string>>,
  expired: boolean,
): LargeBidCheck | null {
  const { amount, reference, referenceKind, confirmationToken } = details;
  if (!amount || !reference || !confirmationToken) return null;
  return {
    amount,
    reference,
    referenceKind: referenceKind === "estimate_high" ? "estimate_high" : "next_bid",
    token: confirmationToken,
    expired,
  };
}

export type BidDialogCheck = {
  /** Changes whenever a different check is asked: another amount, or the same one asked again. */
  identity: string;
  title: string;
  /** The amount as the bidder reads it, for the title row. */
  amountLabel: string;
  /** Why the check is shown again, when the earlier one timed out. */
  expiredLine: string | null;
  body: string;
  consequence: string;
  confirmLabel: string;
  changeLabel: string;
};

/** The words of the check, by the way the amount is bid. */
export function bidDialogCheckCopy(input: {
  check: LargeBidCheck;
  mode: BidMode;
  /** The maximum is left for the room or for before the lot opens, not placed live. */
  absentee: boolean;
  money: (amount: string) => string;
}): BidDialogCheck {
  const { check, mode, absentee, money } = input;
  const amount = money(check.amount);
  const measure = check.referenceKind === "estimate_high" ? "high estimate" : "next bid";
  const maximum = mode === "maximum";
  return {
    identity: [check.amount, check.expired, check.token].join("|"),
    title: "Check this amount",
    amountLabel: amount,
    expiredLine: check.expired
      ? "This check timed out. Look at the amount again and confirm it."
      : null,
    body: `${amount} is more than ten times the ${measure} of ${money(check.reference)}.`,
    consequence: maximum
      ? `We bid for you up to ${amount}, only as much as needed to keep you in the lead.`
      : `If you win, you pay ${amount} plus the buyer's premium.`,
    confirmLabel: !maximum
      ? `Yes, bid ${amount}`
      : absentee
        ? `Yes, leave ${amount} as my maximum`
        : `Yes, set ${amount} as my maximum`,
    changeLabel: "Change amount",
  };
}
