import { describe, expect, it } from "vitest";
import {
  buildAtgSignInFirstUrl,
  parseWhiteLabelSaleLink,
  whiteLabelHost,
  whiteLabelReturnPath,
} from "./atg-white-label-link.js";

const HOST = "auctions.lax.bid";

describe("parseWhiteLabelSaleLink", () => {
  it("accepts a page on the white-label host", () => {
    expect(
      parseWhiteLabelSaleLink(" https://auctions.lax.bid/auctions/9846/laxc10004 ", HOST),
    ).toBe("https://auctions.lax.bid/auctions/9846/laxc10004");
  });

  it("drops a fragment", () => {
    expect(parseWhiteLabelSaleLink("https://auctions.lax.bid/auctions/1/x#top", HOST)).toBe(
      "https://auctions.lax.bid/auctions/1/x",
    );
  });

  it.each([
    "http://auctions.lax.bid/auctions/1/x",
    "https://evil.example/auctions/1/x",
    "https://auctions.lax.bid.evil.example/auctions/1/x",
    "https://user:pw@auctions.lax.bid/auctions/1/x",
    "https://auctions.lax.bid:8443/auctions/1/x",
    "https://auctions.lax.bid/",
    "/auctions/1/x",
    "javascript:alert(1)",
    "https://auctions.lax.bid//evil.example/x",
    "https://auctions.lax.bid/\\evil.example/x",
    "https://auctions.lax.bid\\@evil.example/x",
    "https://auctions.lax.bid@evil.example/x",
    "https://auctions.lax.bid./auctions/1/x",
    "https://xn--auctions-lax-bid.example/auctions/1/x",
    "https://auctions.lax.bid:80/auctions/1/x",
    "",
    "   ",
  ])("refuses %s", (raw) => {
    expect(parseWhiteLabelSaleLink(raw, HOST)).toBeNull();
  });

  it.each([
    ["https://AUCTIONS.LAX.BID/auctions/1/x", "https://auctions.lax.bid/auctions/1/x"],
    ["https://auctions.lax.bid:443/auctions/1/x", "https://auctions.lax.bid/auctions/1/x"],
    ["https://auctions%2Elax.bid/auctions/1/x", "https://auctions.lax.bid/auctions/1/x"],
  ])("normalises %s", (raw, expected) => {
    expect(parseWhiteLabelSaleLink(raw, HOST)).toBe(expected);
  });

  it("refuses null and over-long values", () => {
    expect(parseWhiteLabelSaleLink(null, HOST)).toBeNull();
    expect(
      parseWhiteLabelSaleLink(`https://auctions.lax.bid/${"a".repeat(2100)}`, HOST),
    ).toBeNull();
  });
});

describe("whiteLabelHost", () => {
  it("reads the configured host, else the default", () => {
    expect(whiteLabelHost("https://lax-preview.example.net/x")).toBe("lax-preview.example.net");
    expect(whiteLabelHost(null)).toBe("auctions.lax.bid");
    expect(whiteLabelHost("not a url")).toBe("auctions.lax.bid");
    expect(whiteLabelHost("  ")).toBe("auctions.lax.bid");
  });
});

describe("whiteLabelReturnPath", () => {
  it("keeps the path and query only", () => {
    expect(whiteLabelReturnPath("https://auctions.lax.bid/auctions/9846/laxc10004?x=1")).toBe(
      "/auctions/9846/laxc10004?x=1",
    );
  });
});

describe("buildAtgSignInFirstUrl", () => {
  it("carries the tenant, the callback path and the landing path", () => {
    const url = new URL(
      buildAtgSignInFirstUrl({
        authBaseUrl: "https://account.lax.bid",
        tenantId: HOST,
        returnPath: "/auctions/9846/laxc10004",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://account.lax.bid/account/authorise/");
    expect(url.searchParams.get("tenantId")).toBe(HOST);
    expect(url.searchParams.get("redirectUrl")).toBe(
      "/External/Callback?tenantId=auctions.lax.bid",
    );
    expect(url.searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });
});
