import type { SessionUser } from "@/lib/data/contracts";
import { describe, expect, it } from "vitest";
import {
  auctionsAuthoriseUrl,
  auctionsSignInPath,
  decideAuctionsSignInView,
  freshIssuerSignInPath,
  readAuctionsSignInParams,
  readAuctionsSignInReason,
  suggestedNames,
} from "./auctions-sign-in";
import { isSafeNextPath } from "./safe-next-path";

const params = {
  tenantId: "auctions.lax.bid",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/1?lot=2",
};

const complete: SessionUser = {
  id: "u1",
  email: "jane@example.com",
  name: "Jane Smith",
  role: "client",
  emailVerified: true,
  firstName: "Jane",
  lastName: "Smith",
  mobile: "+447400123456",
  mobileCountry: "GB",
};

describe("auctions sign-in links", () => {
  it("reads the three values and refuses incomplete links", () => {
    expect(readAuctionsSignInParams(params)).toEqual(params);
    expect(readAuctionsSignInParams({ ...params, tenantId: undefined })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, returnUrl: ["a", "b"] })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, redirectUrl: "x".repeat(3000) })).toBeNull();
  });

  it("reads only the known reasons", () => {
    expect(readAuctionsSignInReason({ reason: "details" })).toBe("details");
    expect(readAuctionsSignInReason({ reason: "anything" })).toBeNull();
  });

  it("builds a return path the login page accepts, without the reason", () => {
    const path = auctionsSignInPath(params);
    expect(isSafeNextPath(path)).toBe(true);
    expect(path).not.toContain("reason=");
  });

  it("always points the continue link at the issuer's authorise route", () => {
    const url = new URL(
      auctionsAuthoriseUrl("https://auth.lax.bid/", {
        ...params,
        returnUrl: "https://evil.example/",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://auth.lax.bid/account/authorise/");
  });
});

describe("decideAuctionsSignInView", () => {
  it("continues when the profile is complete and the issuer gave no reason", () => {
    expect(decideAuctionsSignInView(complete, null)).toEqual({ kind: "continue" });
  });

  it("starts a fresh issuer sign-in for sign_in and two_step, even with a Bid session", () => {
    // The Bid session can outlive the issuer's: going straight back to authorise would loop.
    expect(decideAuctionsSignInView(complete, "sign_in")).toEqual({ kind: "fresh_sign_in" });
    expect(decideAuctionsSignInView(complete, "two_step")).toEqual({ kind: "fresh_sign_in" });
    const path = freshIssuerSignInPath(params);
    const url = new URL(path, "https://lax.bid");
    expect(url.pathname).toBe("/api/auth/login");
    expect(url.searchParams.get("switch")).toBe("1");
    expect(url.searchParams.get("next")).toBe(auctionsSignInPath(params));
    expect(url.searchParams.get("next")).not.toContain("reason=");
  });

  it("explains that staff accounts can't be used", () => {
    expect(decideAuctionsSignInView(complete, "staff")).toEqual({ kind: "staff" });
  });

  it("follows the issuer's reason even when the profile looks complete (no bouncing)", () => {
    expect(decideAuctionsSignInView(complete, "details")).toEqual({ kind: "details" });
    expect(decideAuctionsSignInView(complete, "email_unverified")).toEqual({
      kind: "confirm_email",
    });
    expect(decideAuctionsSignInView(complete, "email_unusable")).toEqual({
      kind: "email_unusable",
    });
    expect(decideAuctionsSignInView(complete, "unavailable")).toEqual({ kind: "unavailable" });
  });

  it("asks for details the profile lacks, and explains a deletion in progress", () => {
    expect(decideAuctionsSignInView({ ...complete, lastName: "" }, null)).toEqual({
      kind: "details",
    });
    expect(
      decideAuctionsSignInView({ ...complete, deletionRequestedAt: new Date() }, null),
    ).toEqual({ kind: "unavailable" });
  });
});

describe("suggestedNames", () => {
  it("prefers stored names, else splits the display name", () => {
    expect(suggestedNames({ name: "Jane Mary Smith", firstName: "J" })).toEqual({
      firstName: "J",
      lastName: "",
    });
    expect(suggestedNames({ name: "Jane Mary Smith" })).toEqual({
      firstName: "Jane",
      lastName: "Mary Smith",
    });
  });
});
