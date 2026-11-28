import { describe, expect, it } from "vitest";
import { atgSaleDeepLink } from "./atg-sale-link";

const SITE = new URL("https://auctions.lax.bid");
const SALE = "https://auctions.lax.bid/auctions/9846/laxc10004";

describe("atgSaleDeepLink", () => {
  it("goes to the sale's own page when staff have set it", () => {
    expect(atgSaleDeepLink(SALE, SITE).href).toBe(SALE);
  });

  it("falls back to the White Label home when nothing is set", () => {
    expect(atgSaleDeepLink(undefined, SITE).href).toBe("https://auctions.lax.bid/");
  });

  it.each([
    "https://evil.example/auctions/1",
    "http://auctions.lax.bid/auctions/1",
    "javascript:alert(1)",
    "not a link",
  ])("falls back to the home for an address that is not a page on the site: %s", (link) => {
    expect(atgSaleDeepLink(link, SITE).href).toBe("https://auctions.lax.bid/");
  });

  it("reads the address against the configured host", () => {
    const preview = new URL("https://wl.example");
    expect(atgSaleDeepLink(SALE, preview).href).toBe("https://wl.example/");
  });
});
