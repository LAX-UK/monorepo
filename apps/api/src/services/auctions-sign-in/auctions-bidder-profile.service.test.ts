import { describe, expect, it } from "vitest";
import {
  AuctionsBidderProfileService,
  toAuctionsBidderProfile,
} from "./auctions-bidder-profile.service.js";
import type { AuctionsBidder } from "./auctions-sign-in.ports.js";

const bidder: AuctionsBidder = {
  email: "jane@example.com",
  emailVerified: true,
  firstName: "Jane",
  lastName: "Smith",
  mobile: "+447400123456",
  mobileCountry: "GB",
  phoneNumber: "+447400123456",
  phoneNumberVerified: true,
  suspended: false,
};

describe("toAuctionsBidderProfile", () => {
  it("returns the platform-ready details", () => {
    expect(toAuctionsBidderProfile(bidder)).toEqual({
      status: "ready",
      givenName: "Jane",
      familyName: "Smith",
      phoneNumber: "+447400123456",
      phoneNumberVerified: true,
      countryCode: "GB",
    });
  });

  it("never answers ready for a suspended bidder", () => {
    expect(toAuctionsBidderProfile({ ...bidder, suspended: true })).toEqual({
      status: "suspended",
    });
  });

  it.each([{ firstName: null }, { lastName: "Smith & Co" }, { mobile: null, phoneNumber: null }])(
    "asks for details when Bid can't supply them: %j",
    (gap) => {
      expect(toAuctionsBidderProfile({ ...bidder, ...gap })).toEqual({
        status: "details_required",
      });
    },
  );

  it("asks for details when there is no Bid profile yet", () => {
    expect(toAuctionsBidderProfile(null)).toEqual({ status: "details_required" });
  });

  it("leaves the email to Identity: a long email does not change Bid's answer", () => {
    expect(
      toAuctionsBidderProfile({ ...bidder, email: `${"a".repeat(60)}@example.com` }).status,
    ).toBe("ready");
  });

  it("falls back to the verified phone when the mobile is empty", () => {
    expect(toAuctionsBidderProfile({ ...bidder, mobile: "", mobileCountry: null })).toMatchObject({
      status: "ready",
      phoneNumber: "+447400123456",
      phoneNumberVerified: true,
      countryCode: "GB",
    });
  });
});

describe("AuctionsBidderProfileService", () => {
  it("reads the bidder through its port", async () => {
    const svc = new AuctionsBidderProfileService({ find: async () => bidder });
    expect((await svc.read("u1")).status).toBe("ready");
  });
});
