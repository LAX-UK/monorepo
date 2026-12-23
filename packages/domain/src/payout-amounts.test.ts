import { describe, expect, it } from "vitest";
import {
  minorOfAmount,
  positiveLineMinor,
  poundsLabel,
  requiresSecondPerson,
} from "./payout-amounts.js";
import { stripeDestinationProblem } from "./payout-destination.js";

describe("payout amounts", () => {
  it.each([
    [846_700, "£8,467.00"],
    [5, "£0.05"],
    [0, "£0.00"],
    [-30_000, "-£300.00"],
  ])("labels %i as %s", (minor, label) => {
    expect(poundsLabel(minor)).toBe(label);
  });

  it("reads whole pence from a money string", () => {
    expect(minorOfAmount("84.67")).toBe(8_467);
    expect(minorOfAmount("-120.00")).toBe(-12_000);
  });

  it("needs a second person at and above the threshold only", () => {
    expect(requiresSecondPerson(999, 1_000)).toBe(false);
    expect(requiresSecondPerson(1_000, 1_000)).toBe(true);
  });

  it("adds only the positive lines of the family asked for", () => {
    const lines = [
      { kind: "sale", amount: "500.00" },
      { kind: "adjustment", amount: "250.00" },
      { kind: "adjustment", amount: "-20.00" },
      { kind: "platform_credit", amount: "10.00" },
      { kind: "refund", amount: "-120.00" },
    ];
    expect(positiveLineMinor(lines, "adjustment")).toBe(25_000);
    expect(positiveLineMinor(lines, "other")).toBe(1_000);
  });
});

describe("stripeDestinationProblem", () => {
  it("has none for a seller who can receive transfers", () => {
    expect(stripeDestinationProblem({ hasAccount: true, ready: true })).toBeNull();
  });

  it("counts what is still due when the count is known", () => {
    expect(
      stripeDestinationProblem({ hasAccount: true, ready: false, thingsDue: 2 })?.message,
    ).toBe("Seller's Stripe set-up isn't finished: 2 things due");
    expect(
      stripeDestinationProblem({ hasAccount: true, ready: false, thingsDue: 1 })?.message,
    ).toBe("Seller's Stripe set-up isn't finished: 1 thing due");
  });

  it("names a missing account and an unfinished set-up", () => {
    expect(stripeDestinationProblem({ hasAccount: false, ready: false })?.code).toBe(
      "no_stripe_account",
    );
    expect(stripeDestinationProblem({ hasAccount: true, ready: false })?.code).toBe(
      "stripe_setup_incomplete",
    );
  });
});
