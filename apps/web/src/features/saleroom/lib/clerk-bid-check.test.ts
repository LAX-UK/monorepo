import {
  clerkBidCheckBeforeSend,
  clerkBidCheckFromAnswer,
  clerkBidCheckView,
  formatClerkAmount,
} from "@/features/saleroom/lib/clerk-bid-check";
import { describe, expect, it } from "vitest";

describe("formatClerkAmount", () => {
  it("writes whole pounds without pence and keeps real pence", () => {
    expect(formatClerkAmount("56000.00", "GBP")).toBe("£56,000");
    expect(formatClerkAmount(150000000, "GBP")).toBe("£150,000,000");
    expect(formatClerkAmount("2600.50", "GBP")).toBe("£2,600.50");
  });
});

describe("clerkBidCheckBeforeSend", () => {
  const lot = { nextBid: 2600, startingPrice: "2500.00" };

  it("asks for an amount over ten times the high estimate", () => {
    expect(
      clerkBidCheckBeforeSend({ ...lot, amount: 56000, estimateHigh: "5000.00" }),
    ).toMatchObject({
      amount: "56000.00",
      reference: "5000.00",
      referenceKind: "estimate_high",
      token: null,
      expired: false,
    });
  });

  it("measures against the next bid when the lot has no estimate", () => {
    expect(clerkBidCheckBeforeSend({ ...lot, amount: 56000, estimateHigh: null })).toMatchObject({
      reference: "2600.00",
      referenceKind: "next_bid",
    });
  });

  it("measures against the next bid once the bidding has passed the estimate", () => {
    expect(
      clerkBidCheckBeforeSend({ ...lot, amount: 56000, estimateHigh: "1000.00" }),
    ).toMatchObject({ referenceKind: "next_bid" });
  });

  it("does not ask at exactly ten times, or at or under £1,000", () => {
    expect(clerkBidCheckBeforeSend({ ...lot, amount: 50000, estimateHigh: "5000.00" })).toBeNull();
    expect(
      clerkBidCheckBeforeSend({ ...lot, amount: 50000.01, estimateHigh: "5000.00" }),
    ).not.toBeNull();
    expect(
      clerkBidCheckBeforeSend({
        amount: 1000,
        nextBid: 20,
        startingPrice: "10.00",
        estimateHigh: null,
      }),
    ).toBeNull();
  });

  it("asks for nothing when the amount or the next bid is not known", () => {
    expect(clerkBidCheckBeforeSend({ ...lot, amount: Number.NaN, estimateHigh: null })).toBeNull();
    expect(
      clerkBidCheckBeforeSend({ ...lot, nextBid: null, amount: 56000, estimateHigh: null }),
    ).toBeNull();
  });
});

describe("clerkBidCheckFromAnswer", () => {
  const details = {
    amount: "56000.00",
    reference: "5000.00",
    referenceKind: "estimate_high",
    factor: "10",
    confirmationToken: "tok-1",
    expiresAt: "2026-12-21T12:05:00Z",
  };

  it("reads the check the server asks for, with its token", () => {
    expect(clerkBidCheckFromAnswer("large_bid_confirmation_required", details, false)).toEqual({
      amount: "56000.00",
      reference: "5000.00",
      referenceKind: "estimate_high",
      token: "tok-1",
      expired: false,
    });
  });

  it("marks a check as timed out when the token sent no longer matched, or one was sent", () => {
    expect(clerkBidCheckFromAnswer("large_bid_confirmation_invalid", details, false)?.expired).toBe(
      true,
    );
    expect(clerkBidCheckFromAnswer("large_bid_confirmation_required", details, true)?.expired).toBe(
      true,
    );
  });

  it("ignores every other answer, and details without a token", () => {
    expect(clerkBidCheckFromAnswer("bid_above_ceiling", details, false)).toBeNull();
    expect(clerkBidCheckFromAnswer(undefined, details, false)).toBeNull();
    expect(clerkBidCheckFromAnswer("large_bid_confirmation_required", null, false)).toBeNull();
    expect(
      clerkBidCheckFromAnswer(
        "large_bid_confirmation_required",
        { ...details, confirmationToken: "" },
        false,
      ),
    ).toBeNull();
  });
});

describe("clerkBidCheckView", () => {
  const check = {
    amount: "56000.00",
    reference: "5000.00",
    referenceKind: "estimate_high" as const,
    token: null,
    expired: false,
  };

  it("says what the design says for a lot with an estimate", () => {
    const view = clerkBidCheckView(check, "GBP");
    expect(view.message).toBe("£56,000 is more than ten times the high estimate (£5,000).");
    expect(view.confirmLabel).toBe("Yes, enter £56,000");
    expect(view.changeLabel).toBe("Change amount");
    expect(view.expiredLine).toBeNull();
    expect(view.announcement).toBe(view.message);
  });

  it("names the next bid when there is no estimate, as the bidder's check does", () => {
    const view = clerkBidCheckView(
      { ...check, reference: "2600.00", referenceKind: "next_bid" },
      "GBP",
    );
    expect(view.message).toBe("£56,000 is more than ten times the next bid (£2,600).");
  });

  it("says the check timed out, first, when it is asked again", () => {
    const view = clerkBidCheckView({ ...check, token: "t", expired: true }, "GBP");
    expect(view.expiredLine).toBe("This check timed out. Look at the amount again and confirm it.");
    expect(view.announcement).toBe(`${view.expiredLine} ${view.message}`);
  });

  it("is a different check for another amount, another token or a re-ask", () => {
    const ids = [
      clerkBidCheckView(check, "GBP").identity,
      clerkBidCheckView({ ...check, amount: "60000.00" }, "GBP").identity,
      clerkBidCheckView({ ...check, token: "a" }, "GBP").identity,
      clerkBidCheckView({ ...check, token: "a", expired: true }, "GBP").identity,
    ];
    expect(new Set(ids).size).toBe(4);
  });
});
