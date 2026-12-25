import { describe, expect, it } from "vitest";
import { bidAmountCappedDedupeKey, bidAmountCappedNotice } from "./bid-amount-capped-notice.js";

const money = (amount: string) => `£${Number(amount).toLocaleString("en-GB")}`;

describe("bidAmountCappedNotice", () => {
  it("reads exactly as the design, with the bidder's lot number", () => {
    expect(bidAmountCappedNotice({ lotNumber: 12, ceiling: "100000000.00", money })).toEqual({
      title: "Your maximum on lot 12 was lowered",
      message:
        "Your maximum was above £100,000,000, the most lax bid accepts on this lot, so we bid up to £100,000,000 for you.",
    });
  });

  it("calls a lot with no number 'this lot'", () => {
    expect(bidAmountCappedNotice({ lotNumber: null, ceiling: "5000", money }).title).toBe(
      "Your maximum on this lot was lowered",
    );
  });
});

describe("bidAmountCappedDedupeKey", () => {
  const base = { bidderUserId: "u1", lotId: "lot-1", amount: "250000000", ceiling: "100000000" };

  it("is the same for the same maximum however it is written, so a replay adds no second notice", () => {
    expect(bidAmountCappedDedupeKey(base)).toBe(
      bidAmountCappedDedupeKey({ ...base, amount: "250000000.00", ceiling: "100000000.0" }),
    );
  });

  it("differs by bidder, lot, maximum and ceiling", () => {
    const key = bidAmountCappedDedupeKey(base);
    for (const change of [
      { bidderUserId: "u2" },
      { lotId: "lot-2" },
      { amount: "300000000" },
      { ceiling: "90000000" },
    ]) {
      expect(bidAmountCappedDedupeKey({ ...base, ...change })).not.toBe(key);
    }
  });
});
