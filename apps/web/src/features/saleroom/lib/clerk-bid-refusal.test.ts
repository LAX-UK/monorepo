import {
  type ClerkBidLimitRefusal,
  clerkBidRefusalNotice,
  genericCeilingRefusalMessage,
  isDefiniteBidRefusalCode,
  readClerkBidLimitRefusal,
} from "@/features/saleroom/lib/clerk-bid-refusal";
import { describe, expect, it } from "vitest";

const notice = (refusal: ClerkBidLimitRefusal, bidder = "Paddle 142", amount = 6000) =>
  clerkBidRefusalNotice({ refusal, bidder, amount, currency: "GBP" });

describe("clerkBidRefusalNotice", () => {
  it("names the limit, how much it allows and the next step for each kind", () => {
    expect(notice({ kind: "paddle", limit: "5000.00", available: null })).toEqual({
      title: "Paddle 142's bid of £6,000.00 wasn't placed",
      body: "The paddle's limit for this sale is £5,000.00. Take a bid within the limit. To bid higher, the bidder's limit for this sale must be raised first.",
    });
    expect(
      notice({ kind: "telephone", limit: "8000.00", available: null }, "Tel buyer", 9000),
    ).toEqual({
      title: "Tel buyer's bid of £9,000.00 wasn't placed",
      body: "The telephone booking allows bids up to £8,000.00. Take a bid within the limit. To bid higher, the booking's maximum must be raised first.",
    });
    expect(notice({ kind: "registration", limit: "5000.00", available: null }).body).toBe(
      "Their approved limit for this sale is £5,000.00. Take a bid within the limit. To bid higher, their registration limit must be raised first.",
    );
    expect(notice({ kind: "per_lot", limit: "20000.00", available: "20000.00" }).body).toBe(
      "Their buyer agent authorisation allows up to £20,000.00 a lot. Take a bid within the limit. Only the organisation's owners or admins can raise it.",
    );
  });

  it("gives only the room left on this lot for a buyer agent's total authorisation", () => {
    expect(notice({ kind: "authorisation_total", limit: null, available: "1500.00" }).body).toBe(
      "It's above what their buyer agent authorisation allows in total. They can bid up to £1,500.00 on this lot. Take a bid within the limit. Only the organisation's owners or admins can raise it.",
    );
    expect(notice({ kind: "authorisation_total", limit: null, available: "0.00" }).body).toBe(
      "It's above what their buyer agent authorisation allows in total. There's no room left for them to bid on this lot. Take a bid within the limit. Only the organisation's owners or admins can raise it.",
    );
  });

  it("never shows the total of a limit shared across lots, even if the answer carries one", () => {
    for (const kind of ["organisation", "authorisation_total"] as const) {
      const refusal = readClerkBidLimitRefusal({ kind, limit: "30000.00", available: "1500.00" });
      expect(refusal).not.toBeNull();
      const shown = notice(refusal as ClerkBidLimitRefusal);
      expect(`${shown.title} ${shown.body}`).not.toMatch(/30,000|30000/);
      expect(shown.body).toContain("£1,500.00");
    }
  });

  it("gives only the room left on this lot for the organisation's own limit", () => {
    expect(notice({ kind: "organisation", limit: null, available: "2000.00" }).body).toBe(
      "It's above what their organisation's bidding limit allows. They can bid up to £2,000.00 on this lot. Take a bid within the limit. Only the organisation's owners or admins can raise it.",
    );
    expect(notice({ kind: "organisation", limit: null, available: "0.00" }).body).toBe(
      "It's above what their organisation's bidding limit allows. There's no room left for them to bid on this lot. Take a bid within the limit. Only the organisation's owners or admins can raise it.",
    );
  });
});

describe("readClerkBidLimitRefusal", () => {
  it("reads each limit the API reports", () => {
    expect(readClerkBidLimitRefusal({ kind: "registration", limit: "5000.00" })).toEqual({
      kind: "registration",
      limit: "5000.00",
      available: null,
    });
    expect(
      readClerkBidLimitRefusal({ kind: "organisation", limit: null, available: "2000.00" }),
    ).toEqual({ kind: "organisation", limit: null, available: "2000.00" });
  });

  it("never keeps an organisation's total, even if one is sent", () => {
    expect(
      readClerkBidLimitRefusal({ kind: "organisation", limit: "50000.00", available: "2000.00" }),
    ).toEqual({ kind: "organisation", limit: null, available: "2000.00" });
  });

  it("never keeps a buyer agent's total authorisation, even if one is sent", () => {
    expect(
      readClerkBidLimitRefusal({
        kind: "authorisation_total",
        limit: "30000.00",
        available: "1500.00",
      }),
    ).toEqual({ kind: "authorisation_total", limit: null, available: "1500.00" });
    expect(readClerkBidLimitRefusal({ kind: "authorisation_total", limit: "30000.00" })).toBeNull();
  });

  it("is null for anything that is not a limit refusal", () => {
    expect(readClerkBidLimitRefusal(undefined)).toBeNull();
    expect(readClerkBidLimitRefusal({ kind: "lot_closed", limit: "1.00" })).toBeNull();
    expect(readClerkBidLimitRefusal({ kind: "paddle", limit: "lots" })).toBeNull();
    expect(readClerkBidLimitRefusal({ kind: "organisation", limit: null })).toBeNull();
  });
});

describe("the bid ceiling", () => {
  const ceiling = { kind: "ceiling", limit: "100000000.00", available: "99999000.00" } as const;

  it("reads a ceiling refusal, and tells a lot at its ceiling apart by the answer's code", () => {
    const wire = { kind: "ceiling", limit: "100000000.00", available: "99999000.00" };
    expect(readClerkBidLimitRefusal(wire, "bid_above_ceiling")).toEqual(ceiling);
    expect(readClerkBidLimitRefusal(wire)).toEqual(ceiling);
    expect(readClerkBidLimitRefusal(wire, "lot_at_ceiling")).toEqual({
      ...ceiling,
      kind: "lot_at_ceiling",
    });
    expect(
      readClerkBidLimitRefusal({ kind: "ceiling", limit: "lots", available: null }),
    ).toBeNull();
    expect(
      readClerkBidLimitRefusal({ kind: "ceiling", limit: "100000000.00", available: null }),
    ).toEqual({ kind: "ceiling", limit: "100000000.00", available: null });
  });

  it("says the design's words for an amount over the ceiling", () => {
    const { title, body } = notice(ceiling, "Paddle 142", 150000000);
    expect(title).toBe("Paddle 142's bid wasn't placed");
    expect(body).toBe(
      "£150,000,000 is over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings.",
    );
  });

  it("says the lot is at its ceiling when even the next bid is over it", () => {
    expect(notice({ ...ceiling, kind: "lot_at_ceiling" }, "Tel buyer", 100000010).body).toBe(
      "The next bid would be over this lot's bid ceiling of £100,000,000. A sales manager can raise it in the lot's bidding settings.",
    );
  });
});

describe("the lot at its ceiling, by any of its names", () => {
  const wire = { kind: "ceiling", limit: "100000000.00", available: null };

  it("reads its own code, or the typed above_ceiling code with the reason lot_at_ceiling", () => {
    expect(readClerkBidLimitRefusal(wire, "lot_at_ceiling")?.kind).toBe("lot_at_ceiling");
    expect(
      readClerkBidLimitRefusal(wire, "above_ceiling", { reason: "lot_at_ceiling" })?.kind,
    ).toBe("lot_at_ceiling");
  });

  it("reads any other ceiling answer as an amount over the ceiling", () => {
    expect(readClerkBidLimitRefusal(wire, "bid_above_ceiling")?.kind).toBe("ceiling");
    expect(readClerkBidLimitRefusal(wire, "above_ceiling", {})?.kind).toBe("ceiling");
    expect(readClerkBidLimitRefusal(wire, "above_ceiling", { reason: "other" })?.kind).toBe(
      "ceiling",
    );
    expect(readClerkBidLimitRefusal(wire, "above_ceiling")?.kind).toBe("ceiling");
  });
});

describe("a definite refusal that is not a limit", () => {
  it("knows the codes the API refuses a bid with outright", () => {
    expect(isDefiniteBidRefusalCode("lot_estimate_currency_unsupported")).toBe(true);
    expect(isDefiniteBidRefusalCode("lot_closed")).toBe(true);
    expect(isDefiniteBidRefusalCode("internal_error")).toBe(false);
    expect(isDefiniteBidRefusalCode(undefined)).toBe(false);
  });

  it("says whose bid it was and the server's own words", () => {
    expect(
      clerkBidRefusalNotice({
        message: "This lot cannot take bids online because its estimate is not in pounds.",
        bidder: "Paddle 142",
        amount: 6000,
        currency: "GBP",
      }),
    ).toEqual({
      title: "Paddle 142's bid wasn't placed",
      body: "This lot cannot take bids online because its estimate is not in pounds.",
    });
  });
});

describe("a ceiling refusal without a readable ceiling", () => {
  it("is a definite refusal, not an outcome unknown", () => {
    expect(isDefiniteBidRefusalCode("bid_above_ceiling")).toBe(true);
    expect(isDefiniteBidRefusalCode("lot_at_ceiling")).toBe(true);
  });

  it("says the design's tone without naming an amount", () => {
    expect(
      clerkBidRefusalNotice({
        message: genericCeilingRefusalMessage("bid_above_ceiling"),
        bidder: "Paddle 142",
        amount: 150000000,
        currency: "GBP",
      }),
    ).toEqual({
      title: "Paddle 142's bid wasn't placed",
      body: "This amount is over the lot's bid ceiling. A sales manager can raise it in the lot's bidding settings.",
    });
    expect(genericCeilingRefusalMessage("lot_at_ceiling")).toBe(
      "The next bid would be over this lot's bid ceiling. A sales manager can raise it in the lot's bidding settings.",
    );
    expect(genericCeilingRefusalMessage("lot_closed")).toBeUndefined();
    expect(genericCeilingRefusalMessage(undefined)).toBeUndefined();
  });
});
