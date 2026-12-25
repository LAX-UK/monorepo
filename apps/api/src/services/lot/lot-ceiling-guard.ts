import { parseMoneyToMinorUnits, priceAboveCeilingMessage } from "@auction/domain";
import { type Result, err, ok } from "neverthrow";
import { LotError } from "../../lib/errors.js";
import type { LotServiceDeps } from "./lot-types.js";

/** The money fields of a lot a bid ceiling must leave room for, as staff name them. */
export type LotPriceFields = {
  startingPrice?: string | null | undefined;
  reservePrice?: string | null | undefined;
  buyNowPrice?: string | null | undefined;
  estimateHigh?: string | null | undefined;
};

const LABELS: Record<keyof LotPriceFields, string> = {
  startingPrice: "The starting price",
  reservePrice: "The reserve price",
  buyNowPrice: "The buy-now price",
  estimateHigh: "The high estimate",
};

const ORDER: readonly (keyof LotPriceFields)[] = [
  "startingPrice",
  "reservePrice",
  "buyNowPrice",
  "estimateHigh",
];

const positive = (amount: string | null | undefined): amount is string => {
  if (amount == null || amount.trim() === "" || !/^\d+(\.\d{1,2})?$/.test(amount.trim())) {
    return false;
  }
  return parseMoneyToMinorUnits(amount) > 0n;
};

/**
 * Refuses a starting price, reserve, buy-now price or high estimate above the lot's effective bid
 * ceiling, naming the ceiling and who can raise it (docs/design/bid-limits.md, "Configuration").
 * The ceiling is the larger of the sale's (or the platform's) and the lot's own. Not wired: nothing
 * is refused in tests; elsewhere it throws. Only the fields passed are checked, so a lot saved
 * above the ceiling before it existed can still be edited until one of those fields is changed.
 */
export async function assertPricesWithinCeiling(
  deps: Pick<LotServiceDeps, "bidCeilings">,
  input: { lotId?: string | undefined; saleId: string | null | undefined; prices: LotPriceFields },
): Promise<Result<void, LotError>> {
  const store = deps.bidCeilings;
  const checked = ORDER.filter((key) => positive(input.prices[key]));
  if (checked.length === 0) return ok(undefined);
  if (!store) {
    // Tests build the service without the store; anywhere else a missing one is a wiring bug.
    if (process.env.NODE_ENV === "test") return ok(undefined);
    throw new Error("assertPricesWithinCeiling: bidCeilings is not wired");
  }

  const [lotView, base] = await Promise.all([
    input.lotId ? store.viewLot(input.lotId) : Promise.resolve(null),
    input.saleId ? store.viewSale(input.saleId) : store.viewPlatform(),
  ]);
  const baseCeiling = base?.effective ?? (await store.viewPlatform()).effective;
  const own = lotView?.override ?? null;
  const ceiling =
    own !== null && parseMoneyToMinorUnits(own) > parseMoneyToMinorUnits(baseCeiling)
      ? own
      : baseCeiling;

  for (const key of checked) {
    const amount = input.prices[key] as string;
    if (parseMoneyToMinorUnits(amount) > parseMoneyToMinorUnits(ceiling)) {
      return err(
        new LotError(priceAboveCeilingMessage({ label: LABELS[key], ceiling, level: "lot" })),
      );
    }
  }
  return ok(undefined);
}
