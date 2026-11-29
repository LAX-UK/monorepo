import { describe, expect, it } from "vitest";
import {
  THE_SALEROOM_LINK_ERROR,
  parseTheSaleroomLink,
  theSaleroomLinkInputSchema,
} from "./atg-saleroom-link.js";

describe("parseTheSaleroomLink", () => {
  it("accepts an https address on the the-saleroom host and normalises it", () => {
    expect(
      parseTheSaleroomLink(
        "  https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-id-1 ",
      ),
    ).toBe("https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-id-1");
    expect(parseTheSaleroomLink("https://WWW.THE-SALEROOM.COM/a?b=1#c")).toBe(
      "https://www.the-saleroom.com/a?b=1#c",
    );
  });

  it.each([
    ["http", "http://www.the-saleroom.com/a"],
    ["another host", "https://evil.example/www.the-saleroom.com"],
    ["a look-alike host", "https://www.the-saleroom.com.evil.example/a"],
    ["a sub-domain", "https://a.www.the-saleroom.com/a"],
    ["the bare domain", "https://the-saleroom.com/a"],
    ["sign-in details", "https://user:pw@www.the-saleroom.com/a"],
    ["a port", "https://www.the-saleroom.com:8443/a"],
    ["a script", "javascript:alert(1)"],
    ["not an address", "the-saleroom"],
    ["empty", "  "],
    ["too long", `https://www.the-saleroom.com/${"a".repeat(500)}`],
    ["too long once normalised", `https://www.the-saleroom.com/${"é".repeat(100)}`],
  ])("refuses %s", (_name, value) => {
    expect(parseTheSaleroomLink(value)).toBeNull();
  });

  it("refuses a value that is not text", () => {
    expect(parseTheSaleroomLink(undefined)).toBeNull();
    expect(parseTheSaleroomLink(42)).toBeNull();
  });
});

describe("theSaleroomLinkInputSchema", () => {
  it("turns a blank box or null into 'no link'", () => {
    expect(theSaleroomLinkInputSchema.parse("  ")).toBeNull();
    expect(theSaleroomLinkInputSchema.parse(null)).toBeNull();
  });

  it("keeps a valid address", () => {
    expect(theSaleroomLinkInputSchema.parse("https://www.the-saleroom.com/x")).toBe(
      "https://www.the-saleroom.com/x",
    );
  });

  it("explains a refusal", () => {
    const result = theSaleroomLinkInputSchema.safeParse("https://example.com/x");
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(THE_SALEROOM_LINK_ERROR);
  });
});
