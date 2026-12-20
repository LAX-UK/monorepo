import { describe, expect, it } from "vitest";
import { formatAdminDetailGbpPence } from "./admin-detail-format";
import { quotePrice } from "./delivery-quotes";
import { regionPriceLabel } from "./delivery-regions";
import { startingPriceText } from "./offer-at-auction-form";
import { compareWithZohoPrice, zohoPriceLabel, zohoPriceMinor } from "./zoho-price";

/*
 * Every price string the catalogue forms and lists build, pinned to the exact text staff read
 * before they moved onto the staff formatters. The "before" column is the old expression, kept
 * here as the reference, so a formatter change cannot alter a price.
 */

const PENCE = [0, 1, 5, 50, 99, 100, 1250, 8500, 120050, 480000, 999999, 10_000_000, 123_456_789];

const oldDetail = (pence: number) =>
  new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100);
const oldPounds = (pence: number) =>
  new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    pence / 100,
  );

describe("formatAdminDetailGbpPence", () => {
  it.each([
    [0, "£0.00"],
    [5, "£0.05"],
    [8500, "£85.00"],
    [120050, "£1,200.50"],
    [10_000_000, "£100,000.00"],
    [123_456_789, "£1,234,567.89"],
  ])("writes %i pence as %s", (pence, text) => {
    expect(formatAdminDetailGbpPence(pence)).toBe(text);
  });

  it("matches the text the Intl currency format gave for every amount staff see", () => {
    for (const pence of PENCE) expect(formatAdminDetailGbpPence(pence)).toBe(oldDetail(pence));
  });
});

describe("quotePrice", () => {
  it.each([
    [0, "£0.00"],
    [8500, "£85.00"],
    [120050, "£1,200.50"],
    [10_000_000, "£100,000.00"],
  ])("writes %i pence as %s", (pence, text) => {
    expect(quotePrice(pence)).toBe(text);
  });

  it("matches the old pounds label for every amount", () => {
    for (const pence of PENCE) expect(quotePrice(pence)).toBe(`£${oldPounds(pence)}`);
  });
});

describe("regionPriceLabel", () => {
  it.each([
    [0, "£0.00 fixed"],
    [1500, "£15.00 fixed"],
    [99950, "£999.50 fixed"],
    [10_000_000, "£100,000.00 fixed"],
  ])("writes a fixed price of %i pence as %s", (fixedPricePence, text) => {
    expect(regionPriceLabel({ fixedPricePence })).toBe(text);
  });

  it("says Quote when staff quote the region", () => {
    expect(regionPriceLabel({ fixedPricePence: null })).toBe("Quote");
  });

  it("matches the old label for every amount", () => {
    for (const fixedPricePence of PENCE) {
      expect(regionPriceLabel({ fixedPricePence })).toBe(`£${oldPounds(fixedPricePence)} fixed`);
    }
  });
});

describe("startingPriceText", () => {
  it.each([
    ["250", "250.00"],
    ["250.5", "250.50"],
    ["£1,250.5", "1250.50"],
    ["0.01", "0.01"],
    ["999999999", "999999999.00"],
    ["1 000", "1000.00"],
  ])("reads %s as %s", (typed, text) => {
    expect(startingPriceText(typed)).toBe(text);
  });

  it.each(["", "0", "0.00", "abc", "1.234", "-5", "1234567890"])("rejects %j", (typed) => {
    expect(startingPriceText(typed)).toBeNull();
  });

  it("matches toFixed(2) for every whole and half pound and every pence up to £2,000", () => {
    for (let pence = 1; pence <= 200_000; pence += 1) {
      const typed = `${Math.trunc(pence / 100)}.${String(pence % 100).padStart(2, "0")}`;
      expect(startingPriceText(typed)).toBe(Number(typed).toFixed(2));
    }
  });
});

describe("Zoho price comparison", () => {
  it("labels Zoho's price in pounds and pence", () => {
    expect(zohoPriceLabel("0.01")).toBe("£0.01");
    expect(zohoPriceLabel("4800.00")).toBe("£4,800.00");
    expect(zohoPriceLabel("250.5")).toBe("£250.50");
    expect(zohoPriceLabel("1234567.89")).toBe("£1,234,567.89");
  });

  it("has no label for a price Zoho does not have", () => {
    for (const none of [null, "", "0", "0.00", "-4", "abc", "NaN"]) {
      expect(zohoPriceLabel(none)).toBeNull();
      expect(compareWithZohoPrice(none, "250")).toEqual({ label: null, differs: false });
    }
  });

  it("flags a difference exactly when the typed price is another amount", () => {
    expect(compareWithZohoPrice("4800.00", "4,800")).toEqual({
      label: "£4,800.00",
      differs: false,
    });
    expect(compareWithZohoPrice("4800.5", "£4800.50").differs).toBe(false);
    expect(compareWithZohoPrice("4800.00", "4800.01").differs).toBe(true);
    expect(compareWithZohoPrice("4800.00", "480").differs).toBe(true);
    expect(compareWithZohoPrice("0.10", "0.1").differs).toBe(false);
  });

  it("does not compare a price that is blank or not yet an amount", () => {
    for (const typed of ["", "  ", "abc", "0", "1.234"]) {
      expect(compareWithZohoPrice("4800.00", typed).differs).toBe(false);
    }
  });

  it("decides exactly as the old toFixed comparison for every Zoho price of two decimals", () => {
    const old = (zoho: string, typedText: string) => {
      const typed = startingPriceText(typedText);
      return typed !== null && typed !== Number(zoho).toFixed(2);
    };
    for (let pence = 1; pence <= 150_000; pence += 7) {
      const zoho = `${Math.trunc(pence / 100)}.${String(pence % 100).padStart(2, "0")}`;
      for (const typed of [
        zoho,
        `${Math.trunc(pence / 100)}`,
        `${Math.trunc(pence / 100) + 1}.50`,
      ]) {
        expect(compareWithZohoPrice(zoho, typed).differs).toBe(old(zoho, typed));
      }
      expect(zohoPriceMinor(zoho)).toBe(pence);
    }
  });
});
