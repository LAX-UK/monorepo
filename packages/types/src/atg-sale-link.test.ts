import { describe, expect, it } from "vitest";
import { ATG_SALE_LINK_MAX_LENGTH, parseAtgSaleLink } from "./atg-sale-link.js";

const SITE = "https://auctions.lax.bid";
const SALE = "https://auctions.lax.bid/auctions/9846/laxc10004";

describe("parseAtgSaleLink", () => {
  it("accepts a page on the White Label host and trims it", () => {
    expect(parseAtgSaleLink(`  ${SALE}  `, SITE)).toEqual({ ok: true, url: SALE });
  });

  it("keeps the query and drops the fragment", () => {
    expect(parseAtgSaleLink(`${SALE}?page=2#lots`, SITE)).toEqual({
      ok: true,
      url: `${SALE}?page=2`,
    });
  });

  it("matches the host whatever its letter case", () => {
    expect(parseAtgSaleLink("https://AUCTIONS.lax.bid/auctions/1/x", SITE)).toEqual({
      ok: true,
      url: "https://auctions.lax.bid/auctions/1/x",
    });
  });

  it("refuses nothing, too much, and what is not an address", () => {
    expect(parseAtgSaleLink("  ", SITE)).toEqual({ ok: false, reason: "empty" });
    expect(parseAtgSaleLink(`${SALE}/${"a".repeat(ATG_SALE_LINK_MAX_LENGTH)}`, SITE)).toEqual({
      ok: false,
      reason: "too_long",
    });
    expect(parseAtgSaleLink("auctions.lax.bid/auctions/1", SITE)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("refuses a link that is not https", () => {
    expect(parseAtgSaleLink("http://auctions.lax.bid/auctions/1", SITE)).toEqual({
      ok: false,
      reason: "not_https",
    });
    expect(parseAtgSaleLink("javascript:alert(1)", SITE)).toEqual({
      ok: false,
      reason: "not_https",
    });
  });

  it.each([
    "https://evil.example/auctions/1",
    "https://auctions.lax.bid.evil.example/auctions/1",
    "https://evil.example/https://auctions.lax.bid/auctions/1",
    "https://user:pw@auctions.lax.bid/auctions/1",
    "https://auctions.lax.bid:8443/auctions/1",
    "https://lax.bid/auctions/1",
    "https://auctions.lax.bid@evil.example/auctions/1",
  ])("refuses another site: %s", (link) => {
    expect(parseAtgSaleLink(link, SITE)).toEqual({ ok: false, reason: "wrong_site" });
  });
});
