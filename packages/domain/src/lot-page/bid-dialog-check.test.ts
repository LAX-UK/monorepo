import { describe, expect, it } from "vitest";
import {
  bidDialogCheckCopy,
  largeBidCheckFor,
  largeBidCheckFromDetails,
} from "./bid-dialog-check.js";

const base = { nextBid: "2600.00", startingPrice: "2500.00", estimateHigh: null };

describe("largeBidCheckFor", () => {
  it("asks above ten times the next bid when the lot has no estimate", () => {
    expect(largeBidCheckFor({ ...base, amount: "26000.01" })).toMatchObject({
      reference: "2600.00",
      referenceKind: "next_bid",
      token: null,
      expired: false,
    });
  });

  it("does not ask at exactly ten times, or at or below £1,000", () => {
    expect(largeBidCheckFor({ ...base, amount: "26000.00" })).toBeNull();
    expect(
      largeBidCheckFor({
        nextBid: "10.00",
        startingPrice: "10.00",
        estimateHigh: null,
        amount: "150",
      }),
    ).toBeNull();
  });

  it("measures against the high estimate when it is the larger", () => {
    const check = largeBidCheckFor({ ...base, estimateHigh: "5000.00", amount: "56000.00" });
    expect(check).toMatchObject({ reference: "5000.00", referenceKind: "estimate_high" });
    expect(largeBidCheckFor({ ...base, estimateHigh: "5000.00", amount: "50000.00" })).toBeNull();
  });

  it("asks nothing when there is no amount", () => {
    expect(largeBidCheckFor({ ...base, amount: null })).toBeNull();
  });
});

describe("largeBidCheckFromDetails", () => {
  it("reads the server's answer, with its token", () => {
    expect(
      largeBidCheckFromDetails(
        {
          amount: "56000.00",
          reference: "5000.00",
          referenceKind: "estimate_high",
          confirmationToken: "tok",
        },
        false,
      ),
    ).toEqual({
      amount: "56000.00",
      reference: "5000.00",
      referenceKind: "estimate_high",
      token: "tok",
      expired: false,
    });
  });

  it("gives nothing when the answer is incomplete", () => {
    expect(largeBidCheckFromDetails({ amount: "56000.00" }, false)).toBeNull();
  });
});

describe("bidDialogCheckCopy", () => {
  const money = (amount: string) => `£${Number(amount).toLocaleString("en-GB")}`;
  const check = {
    amount: "56000.00",
    reference: "5000.00",
    referenceKind: "estimate_high" as const,
    token: null,
    expired: false,
  };

  it("uses the copy of the design for a bid with an estimate", () => {
    expect(bidDialogCheckCopy({ check, mode: "next", absentee: false, money })).toEqual({
      identity: "56000.00|false|",
      title: "Check this amount",
      amountLabel: "£56,000",
      expiredLine: null,
      body: "£56,000 is more than ten times the high estimate of £5,000.",
      consequence: "If you win, you pay £56,000 plus the buyer's premium.",
      confirmLabel: "Yes, bid £56,000",
      changeLabel: "Change amount",
    });
  });

  it("tells a check asked again from the one before it", () => {
    const copy = (over: Partial<typeof check>) =>
      bidDialogCheckCopy({ check: { ...check, ...over }, mode: "next", absentee: false, money })
        .identity;
    expect(copy({ token: "t-1" })).not.toBe(copy({}));
    expect(copy({ token: "t-1", expired: true })).not.toBe(copy({ token: "t-1" }));
    expect(copy({ amount: "60000.00" })).not.toBe(copy({}));
  });

  it("uses the copy for a maximum with no estimate", () => {
    const copy = bidDialogCheckCopy({
      check: { ...check, referenceKind: "next_bid", reference: "2600.00" },
      mode: "maximum",
      absentee: false,
      money,
    });
    expect(copy.body).toBe("£56,000 is more than ten times the next bid of £2,600.");
    expect(copy.consequence).toBe(
      "We bid for you up to £56,000, only as much as needed to keep you in the lead.",
    );
    expect(copy.confirmLabel).toBe("Yes, set £56,000 as my maximum");
  });

  it("adds the timed-out line when the check is asked again", () => {
    expect(
      bidDialogCheckCopy({
        check: { ...check, expired: true },
        mode: "next",
        absentee: false,
        money,
      }).expiredLine,
    ).toBe("This check timed out. Look at the amount again and confirm it.");
  });
});
