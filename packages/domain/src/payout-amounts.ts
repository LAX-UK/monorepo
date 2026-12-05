import { parseMoneyToMinorUnits } from "./money-compare.js";

/**
 * Money helpers every payout rule shares, so the figures and the wording staff read come from one
 * place:
 * - `poundsLabel(minor)`: "£8,467.00" from whole pence;
 * - `minorOfAmount(amount)`: whole pence from a money string such as "84.67";
 * - `requiresSecondPerson(netMinor, thresholdMinor)`: whether a payment of that size needs a
 *   second person (at or above the threshold);
 * - `positiveLineMinor(lines, family)`: what the lines of one family add above zero.
 */
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

export function poundsLabel(minor: number): string {
  return money.format(minor / 100);
}

export function minorOfAmount(amount: string): number {
  return Number(parseMoneyToMinorUnits(amount));
}

/** At or above the threshold, a payment needs a second person. */
export function requiresSecondPerson(netMinor: number, thresholdMinor: number): boolean {
  return netMinor >= thresholdMinor;
}

/** A line that carries its own amount in pounds. */
export type AmountedLine = { kind: string; amount: string };

/**
 * What the lines of one family add to a payout beyond what the buyers paid, when above zero:
 * `adjustment` lines, or every other line that is not a sale.
 */
export function positiveLineMinor(
  lines: ReadonlyArray<AmountedLine>,
  family: "adjustment" | "other",
): number {
  return lines
    .filter(
      (line) => line.kind !== "sale" && (line.kind === "adjustment") === (family === "adjustment"),
    )
    .map((line) => minorOfAmount(line.amount))
    .filter((amount) => amount > 0)
    .reduce((sum, amount) => sum + amount, 0);
}
