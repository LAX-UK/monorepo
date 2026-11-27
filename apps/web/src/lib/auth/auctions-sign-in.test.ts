import { describe, expect, it } from "vitest";
import {
  auctionsSignInPath,
  parseAuctionsSignInStep,
  readAuctionsSignInParams,
  suggestedNames,
} from "./auctions-sign-in";
import { isSafeNextPath } from "./safe-next-path";

const params = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/1?lot=2",
};

describe("auctions sign-in params", () => {
  it("reads the three values and refuses incomplete links", () => {
    expect(readAuctionsSignInParams(params)).toEqual(params);
    expect(readAuctionsSignInParams({ ...params, tenantId: undefined })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, returnUrl: ["a", "b"] })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, redirectUrl: "x".repeat(3000) })).toBeNull();
  });

  it("builds a return path the login page accepts", () => {
    const path = auctionsSignInPath(params);
    expect(path.startsWith("/auctions-sign-in?")).toBe(true);
    expect(isSafeNextPath(path)).toBe(true);
  });
});

describe("parseAuctionsSignInStep", () => {
  it("reads each answer", () => {
    expect(
      parseAuctionsSignInStep(200, { data: { status: "ready", location: "https://x/signin-sso" } }),
    ).toEqual({ status: "ready", location: "https://x/signin-sso" });
    expect(
      parseAuctionsSignInStep(200, {
        data: { status: "details_required", missing: ["phone", "bogus"], emailUnusable: false },
      }),
    ).toEqual({ status: "details_required", missing: ["phone"], emailUnusable: false });
    expect(parseAuctionsSignInStep(404, {})).toEqual({ status: "off" });
    expect(parseAuctionsSignInStep(400, {})).toEqual({ status: "invalid" });
    expect(parseAuctionsSignInStep(403, { reason: "deletion_requested" })).toEqual({
      status: "unavailable",
      reason: "deletion_requested",
    });
    expect(parseAuctionsSignInStep(500, {})).toEqual({ status: "error" });
    expect(parseAuctionsSignInStep(200, { data: { status: "ready" } })).toEqual({
      status: "error",
    });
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
