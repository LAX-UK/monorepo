import { TECHNICAL_MAXIMUM_BID_CEILING_MINOR } from "@auction/domain";
import { z } from "zod";

/** The most any bid amount can be, in pounds: the technical maximum for a bid ceiling. */
export const MAX_BID_AMOUNT = Number(TECHNICAL_MAXIMUM_BID_CEILING_MINOR / 100n);

function hasAtMostTwoDecimalPlaces(n: number): boolean {
  return Number.isFinite(n) && Math.round(n * 100) / 100 === n;
}

const TWO_DECIMALS = { message: "Amount must have at most 2 decimal places" };

/** A bid, maximum or step: positive, at most two decimals, and no more than the technical maximum. */
export const bidMoneyAmount = z
  .number()
  .positive()
  .finite()
  .max(MAX_BID_AMOUNT)
  .refine(hasAtMostTwoDecimalPlaces, TWO_DECIMALS);

/** The same, for bodies where the amount may arrive as a string. */
export const coercedBidMoneyAmount = z.coerce
  .number()
  .positive()
  .finite()
  .max(MAX_BID_AMOUNT)
  .refine(hasAtMostTwoDecimalPlaces, TWO_DECIMALS);

/**
 * The confirmation token a bidder sends back after being asked to confirm a large amount. The
 * server accepts and ignores it for now.
 */
export const largeBidConfirmationField = z.string().min(1).max(2048).optional();
