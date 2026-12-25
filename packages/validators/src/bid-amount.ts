import { TECHNICAL_MAXIMUM_BID_CEILING_MINOR } from "@auction/domain";
import { z } from "zod";

/** The most any bid amount can be, in pounds: the technical maximum for a bid ceiling. */
export const MAX_BID_AMOUNT = Number(TECHNICAL_MAXIMUM_BID_CEILING_MINOR / 100n);

function hasAtMostTwoDecimalPlaces(n: number): boolean {
  return Number.isFinite(n) && Math.round(n * 100) / 100 === n;
}

const TWO_DECIMALS = { message: "Amount must have at most 2 decimal places" };

const PLAIN_DECIMAL = /^\d+(\.\d+)?$/;

/**
 * The one place a bid amount body value is read. A number passes through; a string is read only if
 * it is a plain decimal (digits and an optional single '.' with digits after it; the two-decimals check follows). Everything else
 * (booleans, hex, exponent notation, arrays, objects, empty or blank strings) is handed on
 * unchanged so the number check below refuses it with the usual typed error.
 */
function readPlainDecimal(input: unknown): unknown {
  return typeof input === "string" && PLAIN_DECIMAL.test(input) ? Number(input) : input;
}

const boundedBidMoney = z
  .number()
  .positive()
  .finite()
  .max(MAX_BID_AMOUNT)
  .refine(hasAtMostTwoDecimalPlaces, TWO_DECIMALS);

/** A bid, maximum or step: positive, at most two decimals, and no more than the technical maximum. */
export const bidMoneyAmount = boundedBidMoney;

/** The same, for bodies where the amount may arrive as a plain decimal string. */
export const coercedBidMoneyAmount = z.preprocess(readPlainDecimal, boundedBidMoney);

/**
 * The confirmation token a bidder sends back after being asked to confirm a large amount. The
 * server accepts and ignores it for now.
 */
export const largeBidConfirmationField = z.string().min(1).max(2048).optional();
