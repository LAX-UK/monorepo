import type { BidCeilingView } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import { assertPricesWithinCeiling } from "./lot-ceiling-guard.js";

const view = (effective: string, override: string | null = null): BidCeilingView => ({
  override,
  effective,
  inherited: effective,
  platformDefault: "100000000.00",
  maximum: "1000000000.00",
});

function deps(opts: {
  lot?: BidCeilingView | null;
  sale?: BidCeilingView | null;
  platform?: BidCeilingView;
}) {
  return {
    bidCeilings: {
      viewLot: vi.fn().mockResolvedValue(opts.lot ?? null),
      viewSale: vi.fn().mockResolvedValue(opts.sale ?? null),
      viewPlatform: vi.fn().mockResolvedValue(opts.platform ?? view("100000000.00")),
    },
  };
}

const message = (label: string, ceiling: string) =>
  `${label} is over the bid ceiling of ${ceiling}. A sales manager can raise the ceiling in the lot's bidding settings.`;

describe("assertPricesWithinCeiling", () => {
  it("does nothing when the ceiling store is not wired", async () => {
    const result = await assertPricesWithinCeiling(
      { bidCeilings: null },
      { saleId: null, prices: { startingPrice: "999999999999" } },
    );
    expect(result.isOk()).toBe(true);
  });

  it("fails loudly outside tests when the ceiling store is not wired", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      await expect(
        assertPricesWithinCeiling(
          { bidCeilings: null },
          { saleId: null, prices: { startingPrice: "10.00" } },
        ),
      ).rejects.toThrow(/not wired/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["startingPrice", "The starting price"],
    ["reservePrice", "The reserve price"],
    ["buyNowPrice", "The buy-now price"],
    ["estimateHigh", "The high estimate"],
  ] as const)(
    "refuses a %s above the platform default, naming the ceiling and who can raise it",
    async (key, label) => {
      const result = await assertPricesWithinCeiling(deps({}), {
        saleId: null,
        prices: { [key]: "100000000.01" },
      });
      expect(result._unsafeUnwrapErr().message).toBe(message(label, "£100,000,000"));
    },
  );

  it("allows a price exactly at the ceiling", async () => {
    const result = await assertPricesWithinCeiling(deps({}), {
      saleId: null,
      prices: { startingPrice: "100000000.00" },
    });
    expect(result.isOk()).toBe(true);
  });

  it("uses the sale's ceiling for a lot in a sale", async () => {
    const d = deps({ sale: view("250000000.00", "250000000.00") });
    expect(
      (
        await assertPricesWithinCeiling(d, { saleId: "s", prices: { reservePrice: "200000000" } })
      ).isOk(),
    ).toBe(true);
    expect(
      (
        await assertPricesWithinCeiling(d, { saleId: "s", prices: { reservePrice: "250000001" } })
      )._unsafeUnwrapErr().message,
    ).toBe(message("The reserve price", "£250,000,000"));
  });

  it("uses the lot's own override when it is higher than the sale's", async () => {
    const d = deps({ lot: view("500000000.00", "500000000.00"), sale: view("100000000.00") });
    const result = await assertPricesWithinCeiling(d, {
      lotId: "l",
      saleId: "s",
      prices: { buyNowPrice: "400000000" },
    });
    expect(result.isOk()).toBe(true);
  });

  it("ignores empty and missing prices without reading the ceiling", async () => {
    const d = deps({});
    const result = await assertPricesWithinCeiling(d, {
      saleId: null,
      prices: { startingPrice: undefined, reservePrice: "", buyNowPrice: null },
    });
    expect(result.isOk()).toBe(true);
    expect(d.bidCeilings.viewPlatform).not.toHaveBeenCalled();
  });
});
