import { formatMoneyAmount } from "@auction/types";

/** What a lot's price line is read from. */
export type LotPriceLineFacts = {
  estimate?: { low: string; high: string; currency: string } | null | undefined;
  startingPrice: string;
};

function money(amount: string, currency = "GBP"): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  return formatMoneyAmount(value, {
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });
}

/** "Estimate £2,000 to £3,000", or the start price when the lot has no estimate. */
export function lotPriceLine({ estimate, startingPrice }: LotPriceLineFacts): string {
  if (estimate) {
    const { low, high, currency } = estimate;
    return `Estimate ${money(low, currency)} to ${money(high, currency)}`;
  }
  return `Starting at ${money(startingPrice)}`;
}
