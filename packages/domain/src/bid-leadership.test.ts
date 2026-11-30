import { describe, expect, it } from "vitest";
import { bidLeadership, bidParty, isLeadingAs, leadingRefusal } from "./bid-leadership.js";

const actor = { userId: "u1", legalEntityId: "org-a" };

describe("bid leadership", () => {
  it("is none without a leader or for another member", () => {
    expect(bidLeadership(null, actor)).toBe("none");
    expect(bidLeadership({ userId: "u2", legalEntityId: "org-a" }, actor)).toBe("none");
  });

  it("is the same account for the same member and account", () => {
    expect(bidLeadership({ userId: "u1", legalEntityId: "org-a" }, actor)).toBe("same_account");
    expect(isLeadingAs({ userId: "u1", legalEntityId: "org-a" }, actor)).toBe(true);
  });

  it("is another account for the same member leading for a different account", () => {
    const leader = { userId: "u1", legalEntityId: "org-b" };
    expect(bidLeadership(leader, actor)).toBe("other_account");
    expect(isLeadingAs(leader, actor)).toBe(false);
  });

  it("matches a row with no recorded account on the member alone", () => {
    expect(bidLeadership({ userId: "u1", legalEntityId: null }, actor)).toBe("same_account");
  });

  it("reads the member from placedByUserId, then bidderId", () => {
    expect(bidParty({ bidderId: "u1", buyerLegalEntityId: "org-a" })).toEqual(actor);
    expect(bidParty(null)).toBeNull();
  });

  it("refuses self-service bids with the right code and never staff placements", () => {
    expect(leadingRefusal({ userId: "u1", legalEntityId: "org-a" }, actor)?.code).toBe(
      "already_leading",
    );
    expect(leadingRefusal({ userId: "u1", legalEntityId: "org-b" }, actor)).toEqual({
      code: "leading_for_other_account",
      message: "You already lead this lot for another account.",
    });
    expect(leadingRefusal({ userId: "u1", legalEntityId: "org-b" }, actor, "absentee")).toBeNull();
    expect(leadingRefusal(null, actor)).toBeNull();
  });
});
