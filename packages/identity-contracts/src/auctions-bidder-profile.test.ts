import { describe, expect, it } from "vitest";
import {
  AUCTIONS_SIGN_IN_REASONS,
  auctionsBidderProfilePath,
  auctionsBidderProfileSchema,
  buildAuctionsSignInFirstUrl,
  isAuctionsPlatformEmail,
  isAuctionsPlatformName,
  isAuctionsPlatformPhone,
  parseAuctionsSignInReason,
} from "./auctions-bidder-profile.js";

describe("platform rules and reasons", () => {
  it("parses only the listed reasons", () => {
    for (const reason of AUCTIONS_SIGN_IN_REASONS)
      expect(parseAuctionsSignInReason(reason)).toBe(reason);
    expect(parseAuctionsSignInReason("other")).toBeNull();
    expect(parseAuctionsSignInReason(["sign_in"])).toBeNull();
  });

  it("reads the earlier release's unavailable reason as account_unusable", () => {
    expect(parseAuctionsSignInReason("unavailable")).toBe("account_unusable");
    expect(parseAuctionsSignInReason("toString")).toBeNull();
    expect(parseAuctionsSignInReason("__proto__")).toBeNull();
  });

  it("applies the platform's limits", () => {
    expect(isAuctionsPlatformName("Jane")).toBe(true);
    expect(isAuctionsPlatformName("A & B")).toBe(false);
    expect(isAuctionsPlatformName("x".repeat(51))).toBe(false);
    expect(isAuctionsPlatformPhone("+44 (0) 7400 123456")).toBe(true);
    expect(isAuctionsPlatformPhone("07400123456")).toBe(false);
    expect(isAuctionsPlatformEmail("a@b.co")).toBe(true);
    expect(isAuctionsPlatformEmail(`${"a".repeat(45)}@b.com`)).toBe(false);
  });
});

const ready = {
  status: "ready",
  givenName: "Jane",
  familyName: "Smith",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  countryCode: "GB",
};

describe("auctions bidder profile contract", () => {
  it("builds the internal path with an encoded subject", () => {
    expect(auctionsBidderProfilePath("a/b")).toBe(
      "/internal/identity/subjects/a%2Fb/auctions-bidder-profile",
    );
  });

  it("accepts each answer", () => {
    expect(auctionsBidderProfileSchema.parse(ready)).toEqual(ready);
    expect(auctionsBidderProfileSchema.parse({ status: "details_required" })).toEqual({
      status: "details_required",
    });
    expect(auctionsBidderProfileSchema.parse({ status: "suspended" })).toEqual({
      status: "suspended",
    });
  });

  it.each([
    { givenName: "Jane & Co" },
    { familyName: "x".repeat(51) },
    { phoneNumber: "07400 123456" },
    { countryCode: "gb" },
  ])("refuses a ready answer the platform would refuse: %j", (change) => {
    expect(auctionsBidderProfileSchema.safeParse({ ...ready, ...change }).success).toBe(false);
  });
});

describe("buildAuctionsSignInFirstUrl", () => {
  it("carries the tenant, the callback path and the landing path", () => {
    const url = new URL(
      buildAuctionsSignInFirstUrl({
        authBaseUrl: "https://account.lax.bid",
        tenantId: "auctions.lax.bid",
        returnPath: "/auctions/9846/laxc10004",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://account.lax.bid/account/authorise/");
    expect(url.searchParams.get("tenantId")).toBe("auctions.lax.bid");
    expect(url.searchParams.get("redirectUrl")).toBe(
      "/External/Callback?tenantId=auctions.lax.bid",
    );
    expect(url.searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });
});
