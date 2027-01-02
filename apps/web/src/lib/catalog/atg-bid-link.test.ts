import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { atgBidHref, atgSignInFirstEnabled } from "./atg-bid-link";

const SALE_LINK = "https://auctions.lax.bid/auctions/9846/laxc10004";

afterEach(() => vi.unstubAllEnvs());

describe("atgBidHref with sign-in first off", () => {
  it("opens the sale's page when staff have set it", () => {
    expect(atgBidHref({ atgWhiteLabelUrl: SALE_LINK })).toBe(SALE_LINK);
  });

  it("falls back to the White Label home when there is no link", () => {
    expect(atgBidHref({})).toBe("https://auctions.lax.bid/");
    expect(atgBidHref()).toBe("https://auctions.lax.bid/");
  });

  it("ignores a stored link that is not on the White Label host", () => {
    expect(atgBidHref({ atgWhiteLabelUrl: "https://evil.example/auctions/1/x" })).toBe(
      "https://auctions.lax.bid/",
    );
  });

  it("follows the configured White Label host", () => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "https://lax-preview.example.net");
    expect(atgBidHref({ atgWhiteLabelUrl: SALE_LINK })).toBe("https://lax-preview.example.net/");
  });
});

describe("atgBidHref with sign-in first on", () => {
  it("is off when unset or not a yes value", () => {
    expect(atgSignInFirstEnabled()).toBe(false);
    for (const value of ["false", "off", "maybe", ""]) {
      vi.stubEnv("ATG_SSO_LINKS_ENABLED", value);
      expect(atgSignInFirstEnabled()).toBe(false);
    }
  });

  it("reads the flag the way the API does", () => {
    for (const value of ["true", "1", "yes", "on"]) {
      vi.stubEnv("ATG_SSO_LINKS_ENABLED", value);
      expect(atgSignInFirstEnabled()).toBe(true);
    }
  });

  it("goes through the authorise address and lands on the sale's page", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("OIDC_ISSUER_URL", "https://account.lax.bid");
    const url = new URL(atgBidHref({ atgWhiteLabelUrl: SALE_LINK }));
    expect(`${url.origin}${url.pathname}`).toBe("https://account.lax.bid/account/authorise/");
    expect(url.searchParams.get("tenantId")).toBe("auctions.lax.bid");
    expect(url.searchParams.get("redirectUrl")).toBe(
      "/External/Callback?tenantId=auctions.lax.bid",
    );
    expect(url.searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
  });

  it("lands on the home when no sale link is known", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("OIDC_ISSUER_URL", "https://account.lax.bid");
    expect(new URL(atgBidHref({})).searchParams.get("returnUrl")).toBe("/");
  });
});
