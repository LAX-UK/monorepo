import { describe, expect, it } from "vitest";
import {
  auctionsBidderProfilePath,
  auctionsBidderProfileSchema,
} from "./auctions-bidder-profile.js";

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
