import type { SessionUser } from "@/lib/data/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  auctionsAuthoriseUrl,
  auctionsSignInPath,
  canSignInToAuctions,
  readAuctionsSignInParams,
  suggestedNames,
} from "./auctions-sign-in";
import { isSafeNextPath } from "./safe-next-path";

const params = {
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/1?lot=2",
};

const user = { id: "u1", email: "a@b.com", name: "Jane Mary Smith", role: "client" } as SessionUser;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auctions sign-in links", () => {
  it("reads the three values and refuses incomplete links", () => {
    expect(readAuctionsSignInParams(params)).toEqual(params);
    expect(readAuctionsSignInParams({ ...params, tenantId: undefined })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, returnUrl: ["a", "b"] })).toBeNull();
    expect(readAuctionsSignInParams({ ...params, redirectUrl: "x".repeat(3000) })).toBeNull();
  });

  it("builds a sign-in return path the login page accepts", () => {
    const path = auctionsSignInPath(params);
    expect(path.startsWith("/auctions-sign-in?")).toBe(true);
    expect(isSafeNextPath(path)).toBe(true);
  });

  it("always points the continue link at the auth service authorise route", () => {
    vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://auth.lax.bid/");
    const url = new URL(auctionsAuthoriseUrl({ ...params, returnUrl: "https://evil.example/" }));
    expect(url.origin + url.pathname).toBe("https://auth.lax.bid/account/authorise/");
    expect(url.searchParams.get("returnUrl")).toBe("https://evil.example/");
  });

  it("refuses staff accounts", () => {
    expect(canSignInToAuctions(user)).toBe(true);
    expect(canSignInToAuctions({ ...user, role: "staff" })).toBe(false);
    expect(canSignInToAuctions({ ...user, staffRole: "admin" } as SessionUser)).toBe(false);
  });

  it("suggests names from the stored values, else the display name", () => {
    expect(suggestedNames({ ...user, firstName: "J", lastName: null })).toEqual({
      firstName: "J",
      lastName: "",
    });
    expect(suggestedNames(user)).toEqual({ firstName: "Jane", lastName: "Mary Smith" });
    expect(suggestedNames({ ...user, name: "Jane" })).toEqual({ firstName: "Jane", lastName: "" });
  });
});
