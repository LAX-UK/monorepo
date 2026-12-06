import { describe, expect, it } from "vitest";
import { type BidderProfileInput, mapBidderProfile } from "./bidder-profile.category.js";

const AT = new Date("2027-01-11T09:00:00Z");

function input(laxAuctions: BidderProfileInput["laxAuctions"]): BidderProfileInput {
  return {
    subjectId: "subject-1",
    directoryName: null,
    profile: {
      firstName: null,
      lastName: null,
      mobile: null,
      mobileCountry: null,
      dateOfBirth: null,
      signupPersona: null,
      termsAcceptedAt: null,
      termsVersion: null,
      categoryInterestsOnboardingCompletedAt: null,
      preferredPaddleNumber: null,
      createdAt: AT,
    },
    paddles: [],
    interests: [],
    laxAuctions,
    authorisations: [],
  };
}

describe("mapBidderProfile LAX Auctions line", () => {
  it("shows the three times in ISO form", () => {
    const record = mapBidderProfile(
      input({
        joinedAt: AT,
        firstSignedInAt: AT,
        lastSignedInAt: new Date("2027-02-01T00:00:00Z"),
      }),
      "https://bid.example",
    );
    expect(record).toMatchObject({
      laxAuctionsJoinedAt: "2027-01-11T09:00:00.000Z",
      laxAuctionsFirstSignedInAt: "2027-01-11T09:00:00.000Z",
      laxAuctionsLastSignedInAt: "2027-02-01T00:00:00.000Z",
    });
    expect(record).not.toHaveProperty("laxAuctions");
  });

  it("is empty, not missing, when there is no record", () => {
    expect(mapBidderProfile(input(null), "https://bid.example")).toMatchObject({
      laxAuctionsJoinedAt: null,
      laxAuctionsFirstSignedInAt: null,
      laxAuctionsLastSignedInAt: null,
    });
  });
});
