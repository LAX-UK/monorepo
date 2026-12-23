import {
  bidIncrementOptions,
  minNextBidAmount,
  validateBidAmount,
  validatePaddleNumber,
} from "@/features/saleroom/lib/bid-entry";
import { formatMoney } from "@/lib/ui/format";
import { describe, expect, it } from "vitest";

describe("bid-entry", () => {
  it("computes min next bid from current price and increment", () => {
    expect(minNextBidAmount("100.00", "10.00")).toBe(110);
  });

  it("offers increment chip amounts", () => {
    const options = bidIncrementOptions("100.00", "10.00");
    expect(options).toEqual([110, 120, 150]);
  });

  it("rejects bids below minimum", () => {
    expect(validateBidAmount(105, "100.00", "10.00")).toMatch(/at least/);
  });

  it("accepts valid paddle numbers", () => {
    expect(validatePaddleNumber("142")).toBeNull();
    expect(validatePaddleNumber("12")).not.toBeNull();
  });

  // The clerk's refusal text must read exactly as it did when the amount went through toFixed(2).
  it("prints the minimum next bid exactly as the increments table does", () => {
    const rows: [string, string][] = [
      ["0", "0.01"],
      ["0.10", "0.20"],
      ["99.99", "0.01"],
      ["100.00", "10.00"],
      ["1250.00", "50.00"],
      ["4999.95", "0.05"],
      ["12345.67", "250.00"],
      ["1000000.00", "10000.00"],
      ["19.99", "5.00"],
      ["0.30", "0.10"],
    ];
    for (const [current, increment] of rows) {
      const minNext = minNextBidAmount(current, increment);
      const message = validateBidAmount(
        minNext - Number.parseFloat(increment) / 2,
        current,
        increment,
      );
      expect(message).toBe(
        `Bid must be at least ${formatMoney(minNext.toFixed(2))} (current ${formatMoney(current)} + increment)`,
      );
    }
  });

  it("prints a known increment-table row", () => {
    expect(validateBidAmount(1, "1250.00", "50.00")).toBe(
      "Bid must be at least £1,300.00 (current £1,250.00 + increment)",
    );
  });
});
