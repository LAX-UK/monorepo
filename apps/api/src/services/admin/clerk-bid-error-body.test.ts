import { describe, expect, it } from "vitest";
import { clerkBidErrorBody } from "./clerk-bid-error-body.js";

describe("clerkBidErrorBody", () => {
  it("gives the console the token to send back for a large amount", () => {
    const details = {
      amount: "56000.00",
      reference: "5000.00",
      referenceKind: "estimate_high",
      factor: "10",
      confirmationToken: "tok",
      expiresAt: "2026-12-21T12:10:00.000Z",
    };
    expect(
      clerkBidErrorBody({
        message: "Confirm it.",
        code: "large_bid_confirmation_required",
        details,
      }),
    ).toEqual({ error: "Confirm it.", code: "large_bid_confirmation_required", details });
  });

  it("gives the console the ceiling, as a limit and as facts", () => {
    expect(
      clerkBidErrorBody({
        message: "Above.",
        code: "bid_above_ceiling",
        details: { ceiling: "100000000.00", maxAllowed: "99999900.00" },
      }),
    ).toEqual({
      error: "Above.",
      code: "bid_above_ceiling",
      refusal: { kind: "ceiling", limit: "100000000.00", available: "99999900.00" },
      details: { ceiling: "100000000.00", maxAllowed: "99999900.00" },
    });
  });

  it("keeps the details of any other refusal to itself, as before", () => {
    expect(
      clerkBidErrorBody({
        message: "Past the limit",
        code: "organisation_limit_exceeded",
        details: { limitKind: "organisation", limit: "50000.00", available: "2000.00" },
      }),
    ).toEqual({
      error: "Past the limit",
      code: "organisation_limit_exceeded",
      refusal: { kind: "organisation", limit: null, available: "2000.00" },
    });
    expect(
      clerkBidErrorBody({ message: "Closed", code: "lot_closed", details: { a: "b" } }),
    ).toEqual({ error: "Closed", code: "lot_closed" });
  });
});
