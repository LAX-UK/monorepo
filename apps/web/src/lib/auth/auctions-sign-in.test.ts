import type { SessionUser } from "@/lib/data/contracts";
import { describe, expect, it } from "vitest";
import {
  auctionsAuthoriseUrl,
  auctionsLogoutUrl,
  auctionsSignInPath,
  decideAuctionsSignInView,
  freshIssuerSignInPath,
  readAuctionsLogoutReturnUrl,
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

  it("reads the known reasons and no reason as none", () => {
    expect(readAuctionsSignInReason({ reason: "details" })).toBe("details");
    expect(readAuctionsSignInReason({})).toBeNull();
  });

  it("reads the earlier issuer's unavailable reason as account_unusable (old auth, new web)", () => {
    expect(readAuctionsSignInReason({ reason: "unavailable" })).toBe("account_unusable");
  });

  it("fails closed on a reason it doesn't know (new auth, old web style)", () => {
    for (const reason of ["anything", "", ["details", "staff"], "__proto__"]) {
      expect(readAuctionsSignInReason({ reason })).toBe("service_unavailable");
    }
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

describe("sign-out retry link", () => {
  it("repeats the sign-out through the issuer with the same return address", () => {
    const url = new URL(auctionsLogoutUrl("https://auth.lax.bid/", "https://auctions.lax.bid/x"));
    expect(url.origin + url.pathname).toBe("https://auth.lax.bid/account/logout/");
    expect(url.searchParams.get("redirectUrl")).toBe("https://auctions.lax.bid/x");
  });

  it("reads the return address, and refuses a missing one", () => {
    expect(readAuctionsLogoutReturnUrl({ redirectUrl: "https://auctions.lax.bid/" })).toBe(
      "https://auctions.lax.bid/",
    );
    expect(readAuctionsLogoutReturnUrl({})).toBeNull();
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

  it("never continues to authorise on an unrecognised reason", () => {
    const reason = readAuctionsSignInReason({ reason: "from_a_newer_issuer" });
    expect(decideAuctionsSignInView(complete, reason)).toEqual({
      kind: "notice",
      notice: "service_unavailable",
    });
  });

  it("shows the account notice for the earlier issuer's unavailable reason", () => {
    const reason = readAuctionsSignInReason({ reason: "unavailable" });
    expect(decideAuctionsSignInView(complete, reason)).toEqual({
      kind: "notice",
      notice: "account_unusable",
    });
  });

  it("explains that staff accounts can't be used", () => {
    expect(decideAuctionsSignInView(complete, "staff")).toEqual({
      kind: "notice",
      notice: "staff",
    });
  });

  it("refuses a staff session whatever the reason, so staff reach the explanation", () => {
    const staff: SessionUser = { ...complete, role: "staff" };
    for (const reason of [null, "sign_in", "two_step", "details", "email_unverified"] as const) {
      expect(decideAuctionsSignInView(staff, reason)).toEqual({ kind: "notice", notice: "staff" });
    }
  });

  it("follows the issuer's reason even when the profile looks complete (no bouncing)", () => {
    expect(decideAuctionsSignInView(complete, "details")).toEqual({ kind: "details" });
    expect(decideAuctionsSignInView(complete, "email_unverified")).toEqual({
      kind: "confirm_email",
    });
    expect(decideAuctionsSignInView(complete, "email_unusable")).toEqual({
      kind: "notice",
      notice: "email_unusable",
    });
    expect(decideAuctionsSignInView(complete, "account_unusable")).toEqual({
      kind: "notice",
      notice: "account_unusable",
    });
    expect(decideAuctionsSignInView(complete, "account_deleting")).toEqual({
      kind: "notice",
      notice: "account_deleting",
    });
    expect(decideAuctionsSignInView(complete, "service_unavailable")).toEqual({
      kind: "notice",
      notice: "service_unavailable",
    });
  });

  it("asks for details the profile lacks, and explains a deletion in progress", () => {
    expect(decideAuctionsSignInView({ ...complete, lastName: "" }, null)).toEqual({
      kind: "details",
    });
    expect(
      decideAuctionsSignInView({ ...complete, deletionRequestedAt: new Date() }, null),
    ).toEqual({ kind: "notice", notice: "account_deleting" });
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
