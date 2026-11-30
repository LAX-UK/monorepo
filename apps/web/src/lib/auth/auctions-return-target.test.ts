import { describe, expect, it } from "vitest";
import { resolveAuctionsReturnTarget } from "./auctions-return-target";

const site = new URL("https://auctions.lax.bid/");
const home = "https://auctions.lax.bid/";

describe("resolveAuctionsReturnTarget", () => {
  it.each([
    ["https://auctions.lax.bid/auctions/12?lot=4", "https://auctions.lax.bid/auctions/12?lot=4"],
    ["/auctions/12?lot=4", "https://auctions.lax.bid/auctions/12?lot=4"],
    ["/", home],
    ["https://auctions.lax.bid/lot/9#bids", "https://auctions.lax.bid/lot/9"],
  ])("returns to the exact page for %s", (raw, expected) => {
    expect(resolveAuctionsReturnTarget(raw, site)).toBe(expected);
  });

  it.each([
    undefined,
    null,
    "",
    "   ",
    "https://evil.example/auctions/1",
    "https://auctions.lax.bid.evil.example/",
    "https://evil.example\\@auctions.lax.bid/",
    "https://user:pw@auctions.lax.bid/x",
    "http://auctions.lax.bid/x",
    "https://auctions.lax.bid:8443/x",
    "//evil.example/x",
    "/\\evil.example",
    "/path\twith-tab",
    "javascript:alert(1)",
    "not a url",
    `/${"a".repeat(2100)}`,
  ])("falls back to the LAX Auctions home for %j", (raw) => {
    expect(resolveAuctionsReturnTarget(raw, site)).toBe(home);
  });

  it("keeps a base path on the site", () => {
    const withPath = new URL("https://auctions.lax.bid/en/");
    expect(resolveAuctionsReturnTarget("/", withPath)).toBe("https://auctions.lax.bid/");
    expect(resolveAuctionsReturnTarget("junk", withPath)).toBe("https://auctions.lax.bid/en/");
  });
});
