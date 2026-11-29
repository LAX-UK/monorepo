import { describe, expect, it } from "vitest";
import {
  ENQUIRY_ABOUT_MAX_LENGTH,
  buyEnquiryHref,
  lotEnquiryAbout,
  parseEnquiryAbout,
} from "./enquiry-link";

describe("lotEnquiryAbout", () => {
  it("names the lot by number and title", () => {
    expect(lotEnquiryAbout({ lotNumber: 12, title: " Blue Horizon " })).toBe(
      "Lot 12: Blue Horizon",
    );
  });
  it("uses the title alone without a lot number", () => {
    expect(lotEnquiryAbout({ lotNumber: null, title: "Blue Horizon" })).toBe("Blue Horizon");
  });
  it("is null without a title", () => {
    expect(lotEnquiryAbout({ lotNumber: 3 })).toBeNull();
    expect(lotEnquiryAbout({ lotNumber: 3, title: "  " })).toBeNull();
  });
});

describe("buyEnquiryHref", () => {
  it("opens the buying path with the work named, encoded", () => {
    expect(buyEnquiryHref("Lot 12: Blue & Gold")).toBe(
      "/sell/private-sales?path=buy&about=Lot+12%3A+Blue+%26+Gold",
    );
  });
  it("is the plain buying enquiry without a name", () => {
    expect(buyEnquiryHref(null)).toBe("/sell/private-sales?path=buy");
  });
});

describe("parseEnquiryAbout", () => {
  it("round-trips what the link wrote", () => {
    const about = "Lot 12: Blue & Gold";
    const href = new URL(buyEnquiryHref(about), "https://lax.bid");
    expect(parseEnquiryAbout(href.searchParams.get("about"))).toBe(about);
  });
  it("folds control characters and counts whole characters, never splitting one", () => {
    expect(parseEnquiryAbout("Lot 1\n\t:\u0000 Blue   Horizon")).toBe("Lot 1 : Blue Horizon");
    const emoji = parseEnquiryAbout("🙂".repeat(300));
    expect([...emoji]).toHaveLength(ENQUIRY_ABOUT_MAX_LENGTH);
    expect(emoji).not.toMatch(/\uFFFD/);
  });
  it("trims, caps and ignores anything that is not text", () => {
    expect(parseEnquiryAbout("  x  ")).toBe("x");
    expect(parseEnquiryAbout("a".repeat(500))).toHaveLength(ENQUIRY_ABOUT_MAX_LENGTH);
    expect(parseEnquiryAbout(undefined)).toBe("");
    expect(parseEnquiryAbout(["a", "b"])).toBe("");
  });
});
