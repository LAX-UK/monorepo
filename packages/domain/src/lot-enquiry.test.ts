import { describe, expect, it } from "vitest";
import {
  type LotEnquiryEligibilityInput,
  lotAcceptsEnquiry,
  lotEnquiryNow,
  lotEnquirySubject,
  lotEnquiryWorkLabel,
  majorToMinorUnits,
} from "./lot-enquiry.js";

const enquirable: LotEnquiryEligibilityInput = {
  lotStatus: "ended",
  hasWinner: false,
  resultPending: false,
  lotDeleted: false,
  saleStatus: "ended",
  saleIsTest: false,
  saleDeleted: false,
};

describe("lotAcceptsEnquiry", () => {
  it("accepts an ended, unsold lot in a public sale", () => {
    expect(lotAcceptsEnquiry(enquirable)).toBe(true);
  });

  it.each([
    ["sold", { hasWinner: true }],
    ["result still open", { resultPending: true }],
    ["live", { lotStatus: "active" }],
    ["upcoming", { lotStatus: "scheduled" }],
    ["draft", { lotStatus: "draft" }],
    ["withdrawn", { lotStatus: "cancelled" }],
    ["voided", { lotStatus: "voided" }],
    ["deleted", { lotDeleted: true }],
    ["in a test sale", { saleIsTest: true }],
    ["in a draft sale", { saleStatus: "draft" }],
    ["in a cancelled sale", { saleStatus: "cancelled" }],
    ["in a deleted sale", { saleDeleted: true }],
    ["without a sale", { saleStatus: null }],
  ])("refuses a lot that is %s", (_name, change) => {
    expect(lotAcceptsEnquiry({ ...enquirable, ...change })).toBe(false);
  });
});

describe("lot enquiry wording", () => {
  it("names the work with its number", () => {
    const lot = { lotNumber: 12, title: "Untitled (Blue)" };
    expect(lotEnquiryWorkLabel(lot)).toBe("Lot 12, Untitled (Blue)");
    expect(lotEnquirySubject(lot)).toBe("Lot 12 · Untitled (Blue)");
  });

  it("falls back to the title when the lot has no number", () => {
    const lot = { lotNumber: null, title: "Untitled (Blue)" };
    expect(lotEnquiryWorkLabel(lot)).toBe("Untitled (Blue)");
    expect(lotEnquirySubject(lot)).toBe("Untitled (Blue)");
  });
});

describe("majorToMinorUnits", () => {
  it("converts plain amounts", () => {
    expect(majorToMinorUnits("2000")).toBe(200000);
    expect(majorToMinorUnits("2000.5")).toBe(200050);
    expect(majorToMinorUnits("2000.50")).toBe(200050);
    expect(majorToMinorUnits("0.07")).toBe(7);
  });

  it("returns null for anything else", () => {
    expect(majorToMinorUnits(null)).toBeNull();
    expect(majorToMinorUnits(undefined)).toBeNull();
    expect(majorToMinorUnits("")).toBeNull();
    expect(majorToMinorUnits("-5")).toBeNull();
    expect(majorToMinorUnits("1,000")).toBeNull();
    expect(majorToMinorUnits("10.123")).toBeNull();
  });
});

describe("lotEnquiryNow", () => {
  const closedAt = new Date("2026-12-20T18:00:00.000Z");
  it("is not sold while the lot ended without a winner", () => {
    expect(lotEnquiryNow({ status: "ended", hasWinner: false, closedAt })).toEqual({
      kind: "not_sold",
    });
    expect(lotEnquiryNow({ status: "voided", hasWinner: false, closedAt })).toEqual({
      kind: "not_sold",
    });
  });
  it("is sold, with the day it closed, once a winner or buyer exists", () => {
    expect(lotEnquiryNow({ status: "ended", hasWinner: true, closedAt })).toEqual({
      kind: "sold",
      on: "2026-12-20T18:00:00.000Z",
    });
    expect(lotEnquiryNow({ status: "ended", hasWinner: true, closedAt: null })).toEqual({
      kind: "sold",
      on: null,
    });
  });
  it("is not sold when the lot was voided, even with a winner recorded", () => {
    expect(lotEnquiryNow({ status: "voided", hasWinner: true, closedAt })).toEqual({
      kind: "not_sold",
    });
  });
  it("is withdrawn when the lot was cancelled", () => {
    expect(lotEnquiryNow({ status: "cancelled", hasWinner: false, closedAt })).toEqual({
      kind: "withdrawn",
    });
  });
  it("is offered again when the lot is back in a sale", () => {
    expect(lotEnquiryNow({ status: "scheduled", hasWinner: false, closedAt })).toEqual({
      kind: "offered_again",
    });
  });
  it("is deleted when there is no live lot", () => {
    expect(lotEnquiryNow(null)).toEqual({ kind: "deleted" });
  });
});
