/** What the clerk console and door check-in say when a command does not go through. */
export const CLERK_COMMAND_COPY = {
  unreachable: "The saleroom could not be reached. Check the connection, then try again.",
  sessionExpired: "Your session has ended. Sign in again to continue.",
  /** Shown while the console re-reads the room after a command that did not answer cleanly. */
  outcomeUnknown: "Outcome unknown, checking the room…",
  lotNotOnBlock: "This lot is no longer on the block",
} as const;

const RAISE_CEILING = "A sales manager can raise it in the lot's bidding settings.";

const RAISE_THROUGH_OWNERS =
  "Take a bid within the limit. Only the organisation's owners or admins can raise it.";

/**
 * What the clerk is told when a limit refused a paddle or telephone bid, by the limit that did.
 * Money arrives already formatted. A limit shared across lots (the organisation's own limit, or a
 * buyer agent's total authorisation) is never shown, only the room it leaves on this lot.
 */
export const CLERK_BID_REFUSAL_COPY = {
  title: (bidder: string, amount: string) => `${bidder}'s bid of ${amount} wasn't placed`,
  /** For a refusal whose body says the amount, or that is not about a limit. */
  titleWithoutAmount: (bidder: string) => `${bidder}'s bid wasn't placed`,
  /** A definite refusal that came with no words of its own. */
  generic: "The bid was refused. Nothing was placed.",
  /** A ceiling refusal that came without the ceiling, so no amount can be named. */
  genericCeiling: {
    ceiling: `This amount is over the lot's bid ceiling. ${RAISE_CEILING}`,
    lot_at_ceiling: `The next bid would be over this lot's bid ceiling. ${RAISE_CEILING}`,
  },
  /** The telephone bidder, when the booking has no name. */
  unnamedTelephoneBidder: "The telephone bidder",
  room: (available: string) => `They can bid up to ${available} on this lot.`,
  noRoom: "There's no room left for them to bid on this lot.",
  reason: {
    paddle: (limit: string) => `The paddle's limit for this sale is ${limit}.`,
    telephone: (limit: string) => `The telephone booking allows bids up to ${limit}.`,
    registration: (limit: string) => `Their approved limit for this sale is ${limit}.`,
    per_lot: (limit: string) => `Their buyer agent authorisation allows up to ${limit} a lot.`,
    authorisation_total: "It's above what their buyer agent authorisation allows in total.",
    organisation: "It's above what their organisation's bidding limit allows.",
    ceiling: (amount: string, limit: string) =>
      `${amount} is over this lot's bid ceiling of ${limit}.`,
    lot_at_ceiling: (limit: string) =>
      `The next bid would be over this lot's bid ceiling of ${limit}.`,
  },
  next: {
    paddle:
      "Take a bid within the limit. To bid higher, the bidder's limit for this sale must be raised first.",
    telephone:
      "Take a bid within the limit. To bid higher, the booking's maximum must be raised first.",
    registration:
      "Take a bid within the limit. To bid higher, their registration limit must be raised first.",
    per_lot: RAISE_THROUGH_OWNERS,
    authorisation_total: RAISE_THROUGH_OWNERS,
    organisation: RAISE_THROUGH_OWNERS,
    ceiling: RAISE_CEILING,
    lot_at_ceiling: RAISE_CEILING,
  },
} as const;

/**
 * What the clerk is asked when a paddle or telephone amount is far above what the lot is expected
 * to make: one inline line, two buttons. The measure is the high estimate, or the next bid when the
 * lot has no estimate or the bidding has passed it. Money arrives already formatted.
 */
export const CLERK_BID_CHECK_COPY = {
  body: (amount: string, measure: "high estimate" | "next bid", reference: string) =>
    `${amount} is more than ten times the ${measure} (${reference}).`,
  /** Said above the line when the server's token no longer matched, the same words as the bidder's. */
  expired: "This check timed out. Look at the amount again and confirm it.",
  confirm: (amount: string) => `Yes, enter ${amount}`,
  change: "Change amount",
} as const;
