import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { checkBookingLimitCeiling } from "./booking-limit-ceiling.js";

function lot(id: string, over: Partial<Lot> = {}): Lot {
  return {
    id,
    auctionType: "english",
    startingPrice: "2500.00",
    currentPrice: "2500.00",
    minBidIncrement: "100.00",
    marketingDetails: {},
    ...over,
  } as Lot;
}

function reader(ceilings: Record<string, string>) {
  return {
    forLots: vi.fn(async (ids: readonly string[]) => {
      const map = new Map<string, string>();
      for (const id of ids) if (ceilings[id]) map.set(id, ceilings[id]);
      return map;
    }),
  };
}

describe("checkBookingLimitCeiling", () => {
  it("accepts an amount at or below the ceiling", async () => {
    const r = reader({ a: "100000000.00" });
    expect(await checkBookingLimitCeiling(r, { lots: [lot("a")], amount: 100_000_000 })).toBeNull();
  });

  it("refuses an amount above the ceiling with the typed code and the highest valid step", async () => {
    const r = reader({ a: "10000.00" });
    const refusal = await checkBookingLimitCeiling(r, { lots: [lot("a")], amount: 10_050 });
    expect(refusal?.code).toBe("bid_above_ceiling");
    expect(refusal?.status).toBe(400);
    expect(refusal?.details).toEqual({ ceiling: "10000.00", maxAllowed: "10000.00" });
  });

  it("is decided by the lot with the highest ceiling", async () => {
    const r = reader({ a: "10000.00", b: "50000.00" });
    const lots = [lot("a"), lot("b")];
    expect(await checkBookingLimitCeiling(r, { lots, amount: 40_000 })).toBeNull();
    const refusal = await checkBookingLimitCeiling(r, { lots, amount: 60_000 });
    expect(refusal?.details?.ceiling).toBe("50000.00");
  });

  it("refuses above the ceiling even when the lot's next bid is already above it", async () => {
    const r = reader({ a: "2000.00" });
    const refusal = await checkBookingLimitCeiling(r, { lots: [lot("a")], amount: 3000 });
    expect(refusal?.code).toBe("bid_above_ceiling");
    expect(refusal?.details).toEqual({ ceiling: "2000.00" });
  });

  it("accepts an amount within the ceiling when the lot's next bid is above it", async () => {
    const r = reader({ a: "2000.00" });
    expect(await checkBookingLimitCeiling(r, { lots: [lot("a")], amount: 2000 })).toBeNull();
  });

  it("ignores a foreign-currency estimate and an empty lot list", async () => {
    const r = reader({ a: "10000.00" });
    const foreign = lot("a", {
      marketingDetails: { estimate: { low: "1", high: "5000", currency: "USD" } },
    } as Partial<Lot>);
    expect(await checkBookingLimitCeiling(r, { lots: [foreign], amount: 9000 })).toBeNull();
    expect(await checkBookingLimitCeiling(r, { lots: [], amount: 9e9 })).toBeNull();
  });

  it("reads on the connection it is given", async () => {
    const r = reader({ a: "10000.00" });
    const conn = {};
    await checkBookingLimitCeiling(r, { lots: [lot("a")], amount: 1, conn });
    expect(r.forLots).toHaveBeenCalledWith(["a"], conn);
  });
});
