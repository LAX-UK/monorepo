import type { BuyerAgentAuthorisationView } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  authorisationStatePresentation,
  formatPounds,
  liveAuthorisationsFor,
  revokeConsequence,
  summariseAuthorisation,
} from "./authorisation-presenter";

const base: BuyerAgentAuthorisationView = {
  id: "a1",
  userId: "agent-1",
  userName: "Adam Agent",
  userEmail: "adam@example.test",
  saleId: null,
  saleTitle: null,
  bidLimit: "10000.00",
  totalLimit: null,
  validFrom: "2026-10-27T12:00:00.000Z",
  validUntil: null,
  status: "active",
  scheduled: false,
  expired: false,
  createdByName: "Olivia Owner",
  createdAt: "2026-10-27T12:00:00.000Z",
  revokedAt: null,
  revokedReason: null,
};

describe("summariseAuthorisation", () => {
  it("reads an all-sales authorisation with a limit and no end", () => {
    expect(summariseAuthorisation(base)).toEqual({
      scope: "All sales",
      limit: "Up to £10,000",
      window: "No end date",
    });
  });

  it("reads one sale, no limit, a later start and an end in London days", () => {
    expect(
      summariseAuthorisation({
        ...base,
        saleId: "s1",
        saleTitle: "Modern British",
        bidLimit: null,
        scheduled: true,
        validFrom: "2026-11-01T00:00:00.000Z",
        validUntil: "2026-11-30T23:59:00.000Z",
      }),
    ).toEqual({
      scope: "Modern British",
      limit: "No limit",
      window: "From 1 Nov 2026 to 30 Nov 2026",
    });
  });
});

describe("authorisationStatePresentation", () => {
  it.each([
    [{}, "Can bid"],
    [{ scheduled: true }, "Starts later"],
    [{ expired: true }, "Ended"],
    [{ status: "revoked" as const }, "Revoked"],
  ])("labels %j as %s", (over, label) => {
    expect(authorisationStatePresentation({ ...base, ...over }).label).toBe(label);
  });
});

describe("liveAuthorisationsFor", () => {
  it("keeps one member's active ones, the sale-specific first", () => {
    const list = [
      base,
      { ...base, id: "a2", saleId: "s1", saleTitle: "Modern British" },
      { ...base, id: "a3", status: "revoked" as const },
      { ...base, id: "a4", expired: true },
      { ...base, id: "a5", userId: "someone-else" },
    ];
    expect(liveAuthorisationsFor(list, "agent-1").map((a) => a.id)).toEqual(["a2", "a1"]);
  });
});

describe("formatPounds and revokeConsequence", () => {
  it("formats whole and part pounds", () => {
    expect(formatPounds("2500.50")).toBe("£2,500.50");
    expect(formatPounds(10000)).toBe("£10,000");
  });

  it("keeps whole pounds whole and part pounds to the penny, at any size", () => {
    expect(formatPounds(0)).toBe("£0");
    expect(formatPounds("0")).toBe("£0");
    expect(formatPounds(1234567)).toBe("£1,234,567");
    expect(formatPounds("150000.00")).toBe("£150,000");
    expect(formatPounds(2500.5)).toBe("£2,500.50");
    expect(formatPounds("0.5")).toBe("£0.50");
  });

  it("prints negative and negative-zero amounts exactly as main did: a hyphen-minus, even on zero", () => {
    expect(formatPounds(-500)).toBe("-\u00a3500");
    expect(formatPounds("-500.00")).toBe("-\u00a3500");
    expect(formatPounds(-2500.5)).toBe("-\u00a32,500.50");
    expect(formatPounds(-0)).toBe("-\u00a30");
    expect(formatPounds("-0")).toBe("-\u00a30");
    expect(formatPounds("-0.00")).toBe("-\u00a30");
    expect(formatPounds(-0.004)).toBe("-\u00a30.00");
    expect(formatPounds("-0.004")).toBe("-\u00a30.00");
    expect(formatPounds(-500)).not.toContain("\u2212");
  });

  it("gives nothing for an empty or invalid amount", () => {
    expect(formatPounds("")).toBe("");
    expect(formatPounds("abc")).toBe("");
    expect(formatPounds(Number.NaN)).toBe("");
    expect(formatPounds(Number.POSITIVE_INFINITY)).toBe("");
  });

  it("says who loses what and that placed bids stand", () => {
    expect(revokeConsequence(base, "Northbank Gallery")).toBe(
      "Adam Agent will no longer be able to bid for Northbank Gallery in any sale. Bids already placed stand.",
    );
  });
});

describe("formatPounds output", () => {
  /** What the formatter produced before it moved onto the kit's money formatter. */
  const legacy = (n: number) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: "GBP",
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(n);

  it.each([
    ["10000", "£10,000"],
    ["10000.00", "£10,000"],
    ["2500.5", "£2,500.50"],
    ["2500.50", "£2,500.50"],
    ["0.5", "£0.50"],
    ["0", "£0"],
    ["1234567.89", "£1,234,567.89"],
    ["2500.567", "£2,500.57"],
    ["1.005", legacy(1.005)],
    ["0.285", legacy(0.285)],
  ])("reads %s as %s", (input, expected) => {
    expect(formatPounds(input)).toBe(expected);
    expect(formatPounds(Number.parseFloat(input))).toBe(legacy(Number.parseFloat(input)));
  });

  it("gives nothing for an amount that is not a number", () => {
    expect(formatPounds("abc")).toBe("");
    expect(formatPounds(Number.NaN)).toBe("");
  });
});
