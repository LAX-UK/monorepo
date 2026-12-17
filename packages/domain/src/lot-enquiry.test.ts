import { describe, expect, it } from "vitest";
import {
  type LotEnquiryEligibilityInput,
  lotAcceptsEnquiry,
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
