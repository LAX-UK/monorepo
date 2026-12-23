import {
  auctionsBidderProfileSchema,
  isAuctionsPlatformEmail,
} from "@auction/identity-contracts/auctions-sign-in";
import { describe, expect, it } from "vitest";
import {
  type AuctionsSignInProfile,
  auctionsSignInDetailsSchema,
  resolveAuctionsBidderDetails,
  resolveAuctionsSignInIdentity,
} from "./auctions-sign-in.js";

describe("resolveAuctionsBidderDetails and isAuctionsSignInEmail", () => {
  const bid = {
    firstName: "Jane",
    lastName: "Smith",
    mobile: "+447400123456",
    mobileCountry: "GB",
    phoneNumber: null,
    phoneNumberVerified: false,
  };

  it("decides on name and phone alone", () => {
    expect(resolveAuctionsBidderDetails(bid)).toEqual({
      ok: true,
      details: {
        givenName: "Jane",
        familyName: "Smith",
        phoneNumber: "+447400123456",
        phoneNumberVerified: false,
        countryCode: "GB",
      },
    });
    expect(resolveAuctionsBidderDetails({ ...bid, firstName: "" })).toEqual({
      ok: false,
      missing: ["firstName"],
    });
  });

  it("produces only answers Identity's contract accepts", () => {
    const cases = [
      bid,
      {
        ...bid,
        firstName: "  Jane  ",
        mobile: "",
        phoneNumber: "+33612345678",
        phoneNumberVerified: true,
      },
      { ...bid, lastName: "O'Brien-Smith", mobileCountry: null },
      { ...bid, firstName: "x".repeat(50) },
    ];
    for (const fields of cases) {
      const r = resolveAuctionsBidderDetails(fields);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(
          auctionsBidderProfileSchema.safeParse({ status: "ready", ...r.details }).success,
        ).toBe(true);
      }
    }
  });

  it("accepts emails of up to 50 characters", () => {
    expect(isAuctionsPlatformEmail("jane@example.com")).toBe(true);
    expect(isAuctionsPlatformEmail(`${"a".repeat(39)}@example.com`)).toBe(false);
    expect(isAuctionsPlatformEmail(" ")).toBe(false);
  });
});

const complete: AuctionsSignInProfile = {
  email: "jane@example.com",
  emailVerified: true,
  firstName: "Jane",
  lastName: "Smith",
  mobile: "+447400123456",
  mobileCountry: "GB",
  phoneNumber: null,
  phoneNumberVerified: false,
};

describe("resolveAuctionsSignInIdentity", () => {
  it("returns the identity when every detail is present", () => {
    const r = resolveAuctionsSignInIdentity(complete);
    expect(r).toEqual({
      ok: true,
      identity: {
        email: "jane@example.com",
        emailVerified: true,
        givenName: "Jane",
        familyName: "Smith",
        phoneNumber: "+447400123456",
        phoneNumberVerified: false,
        countryCode: "GB",
      },
    });
  });

  it("marks the phone verified only when the verified number is the one sent", () => {
    const same = resolveAuctionsSignInIdentity({
      ...complete,
      phoneNumber: "+447400123456",
      phoneNumberVerified: true,
    });
    expect(same.ok && same.identity.phoneNumberVerified).toBe(true);
    const other = resolveAuctionsSignInIdentity({
      ...complete,
      phoneNumber: "+447400999999",
      phoneNumberVerified: true,
    });
    expect(other.ok && other.identity.phoneNumberVerified).toBe(false);
  });

  it("falls back to the verified phone when the mobile is an empty string", () => {
    const r = resolveAuctionsSignInIdentity({
      ...complete,
      mobile: "  ",
      phoneNumber: "+447400123456",
      phoneNumberVerified: true,
    });
    expect(r.ok && r.identity.phoneNumberVerified).toBe(true);
  });

  it("falls back to the verified phone and derives its country", () => {
    const r = resolveAuctionsSignInIdentity({
      ...complete,
      mobile: null,
      mobileCountry: null,
      phoneNumber: "+33612345678",
      phoneNumberVerified: true,
    });
    expect(r.ok && r.identity).toMatchObject({
      phoneNumber: "+33612345678",
      countryCode: "FR",
      phoneNumberVerified: true,
    });
  });

  it("lists every missing detail", () => {
    const r = resolveAuctionsSignInIdentity({
      ...complete,
      firstName: null,
      lastName: "  ",
      mobile: null,
    });
    expect(r).toEqual({
      ok: false,
      missing: ["firstName", "lastName", "phone"],
      emailUnusable: false,
    });
  });

  it("treats names the platform rejects as missing", () => {
    for (const firstName of ["Jane & Co", "<b>", 'Jane "J"', "A^B", "x".repeat(51)]) {
      const r = resolveAuctionsSignInIdentity({ ...complete, firstName });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.missing).toEqual(["firstName"]);
    }
  });

  it("treats a phone that is not in international form as missing", () => {
    const r = resolveAuctionsSignInIdentity({ ...complete, mobile: "07400 123456" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missing).toEqual(["phone"]);
  });

  it("flags an email longer than the platform accepts", () => {
    const r = resolveAuctionsSignInIdentity({
      ...complete,
      email: `${"a".repeat(45)}@example.com`,
    });
    expect(r).toEqual({ ok: false, missing: [], emailUnusable: true });
  });
});

describe("auctionsSignInDetailsSchema", () => {
  it("normalises the mobile to international form", () => {
    const r = auctionsSignInDetailsSchema.safeParse({
      firstName: " Jane ",
      lastName: "Smith",
      phone: { country: "GB", number: "07400 123456" },
    });
    expect(r.success && r.data).toEqual({
      firstName: "Jane",
      lastName: "Smith",
      mobile: "+447400123456",
      mobileCountry: "GB",
    });
  });

  it("accepts what resolveAuctionsSignInIdentity accepts", () => {
    const r = auctionsSignInDetailsSchema.safeParse({
      firstName: "Jane",
      lastName: "Smith",
      phone: { country: "GB", number: "7400123456" },
    });
    expect(r.success).toBe(true);
    if (r.success) {
      const resolved = resolveAuctionsSignInIdentity({ ...complete, ...r.data });
      expect(resolved.ok).toBe(true);
    }
  });

  it("rejects empty fields, forbidden characters and an invalid number", () => {
    const r = auctionsSignInDetailsSchema.safeParse({
      firstName: "",
      lastName: "Smith & Sons",
      phone: { country: "GB", number: "123" },
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const byPath = Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
      expect(byPath.firstName).toBe("Enter your first name");
      expect(byPath.lastName).toBe(`Last name can't include ^ & < > or "`);
      expect(byPath["phone.number"]).toMatch(/valid phone number/);
    }
  });

  it("asks for a mobile number when it is empty", () => {
    const r = auctionsSignInDetailsSchema.safeParse({
      firstName: "Jane",
      lastName: "Smith",
      phone: { country: "GB", number: "" },
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Enter your mobile number");
  });
});
