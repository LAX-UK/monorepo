import { describe, expect, it } from "vitest";
import {
  memberEligibleForStaffInRoomCheckIn,
  memberMayRegisterForSale,
  memberRequiresWebSaleRegistration,
  saleAllowsInRoomCheckIn,
  saleRegistersEveryBidder,
  shouldEnforceRegistrationBidLimit,
} from "./sale-registration-policy.js";

describe("sale-registration-policy", () => {
  it("memberRequiresWebSaleRegistration is buyer_agent only", () => {
    expect(memberRequiresWebSaleRegistration("buyer_agent")).toBe(true);
    expect(memberRequiresWebSaleRegistration("owner")).toBe(false);
    expect(memberRequiresWebSaleRegistration(null)).toBe(false);
  });

  it.each(["owner", "admin", "buyer_agent"] as const)("lists %s for in-room check-in", (role) => {
    expect(memberEligibleForStaffInRoomCheckIn(role)).toBe(true);
  });

  it.each(["finance", "consignor", "viewer", "specialist", "staff"] as const)(
    "never lists %s for in-room check-in",
    (role) => {
      expect(memberEligibleForStaffInRoomCheckIn(role)).toBe(false);
    },
  );

  it("never lists a missing role", () => {
    expect(memberEligibleForStaffInRoomCheckIn(null)).toBe(false);
  });

  it("saleAllowsInRoomCheckIn for saleroom modes", () => {
    expect(saleAllowsInRoomCheckIn("hybrid")).toBe(true);
    expect(saleAllowsInRoomCheckIn("onsite")).toBe(true);
    expect(saleAllowsInRoomCheckIn("online")).toBe(false);
  });

  it("shouldEnforceRegistrationBidLimit when approved reg exists", () => {
    expect(shouldEnforceRegistrationBidLimit(true)).toBe(true);
    expect(shouldEnforceRegistrationBidLimit(false)).toBe(false);
  });

  it("only in-room-only sales register every bidder", () => {
    expect(saleRegistersEveryBidder("onsite")).toBe(true);
    expect(saleRegistersEveryBidder("hybrid")).toBe(false);
    expect(saleRegistersEveryBidder("online")).toBe(false);
  });

  it("in-room sales let owners, admins and agents register; others never", () => {
    for (const role of ["owner", "admin", "buyer_agent"] as const) {
      expect(memberMayRegisterForSale(role, "onsite")).toBe(true);
    }
    for (const role of ["finance", "viewer", "consignor", null] as const) {
      expect(memberMayRegisterForSale(role, "onsite")).toBe(false);
    }
  });

  it("web-bidding sales keep registration to buyer agents", () => {
    for (const mode of ["online", "hybrid", undefined] as const) {
      expect(memberMayRegisterForSale("buyer_agent", mode)).toBe(true);
      expect(memberMayRegisterForSale("owner", mode)).toBe(false);
    }
  });
});
