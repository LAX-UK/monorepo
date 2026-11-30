import { describe, expect, it } from "vitest";
import { settleProxyPrice } from "./bid-money.js";

describe("settleProxyPrice", () => {
  it("settles large ceiling gap in one step (5001 when max 10000 vs 5000)", () => {
    const price = settleProxyPrice({
      winnerCeiling: "10000.00",
      runnerUpCeiling: "5000.00",
      winnerStep: "1.00",
    });
    expect(price).toBe("5001.00");
  });

  it("returns null when there is no competing proxy", () => {
    const price = settleProxyPrice({
      winnerCeiling: "500.00",
      runnerUpCeiling: null,
      winnerStep: "10.00",
    });
    expect(price).toBeNull();
  });

  it("uses winner step above runner-up ceiling", () => {
    const price = settleProxyPrice({
      winnerCeiling: "500.00",
      runnerUpCeiling: "300.00",
      winnerStep: "10.00",
    });
    expect(price).toBe("310.00");
  });

  const scenarios: Array<{
    name: string;
    winnerCeiling: string;
    runnerUpCeiling: string | null;
    winnerStep?: string;
    reservePrice?: string | null;
    expected: string | null;
  }> = [
    {
      name: "equal maximums settle at the maximum",
      winnerCeiling: "200.00",
      runnerUpCeiling: "200.00",
      expected: "200.00",
    },
    {
      name: "a winner one step clear is capped at its maximum",
      winnerCeiling: "205.00",
      runnerUpCeiling: "200.00",
      expected: "205.00",
    },
    {
      name: "a sole maximum below the reserve stays where it is",
      winnerCeiling: "400.00",
      runnerUpCeiling: null,
      reservePrice: "500.00",
      expected: null,
    },
    {
      name: "a sole maximum at the reserve lifts the price to it",
      winnerCeiling: "500.00",
      runnerUpCeiling: null,
      reservePrice: "500.00",
      expected: "500.00",
    },
    {
      name: "a sole maximum above the reserve lifts the price to the reserve, not the maximum",
      winnerCeiling: "1000.00",
      runnerUpCeiling: null,
      reservePrice: "500.00",
      expected: "500.00",
    },
    {
      name: "a rival below the reserve is lifted to the reserve",
      winnerCeiling: "1000.00",
      runnerUpCeiling: "400.00",
      reservePrice: "500.00",
      expected: "500.00",
    },
    {
      name: "a rival above the reserve is beaten by one step as usual",
      winnerCeiling: "1000.00",
      runnerUpCeiling: "600.00",
      reservePrice: "500.00",
      expected: "610.00",
    },
    {
      name: "a maximum below the reserve is not lifted",
      winnerCeiling: "450.00",
      runnerUpCeiling: "400.00",
      reservePrice: "500.00",
      expected: "410.00",
    },
    {
      name: "a blank reserve is no reserve",
      winnerCeiling: "1000.00",
      runnerUpCeiling: null,
      reservePrice: "",
      expected: null,
    },
  ];

  it.each(scenarios)("$name", (s) => {
    expect(
      settleProxyPrice({
        winnerCeiling: s.winnerCeiling,
        runnerUpCeiling: s.runnerUpCeiling,
        winnerStep: s.winnerStep ?? "10.00",
        reservePrice: s.reservePrice ?? null,
      }),
    ).toBe(s.expected);
  });
});
