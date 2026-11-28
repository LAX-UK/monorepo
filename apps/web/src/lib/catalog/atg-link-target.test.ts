import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { atgSaleHref } from "./atg-link-target";

const SALE = "https://auctions.lax.bid/auctions/9846/laxc10004";

describe("atgSaleHref", () => {
  beforeEach(() => {
    vi.stubEnv("ATG_WHITE_LABEL_BASE_URL", "https://auctions.lax.bid");
    vi.stubEnv("OIDC_ISSUER_URL", "https://auth.lax.bid");
    vi.stubEnv("ATG_SSO_TENANT_ID", "tenant-1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is the sale's page when sign-in first is off, which is the default", () => {
    expect(atgSaleHref(SALE)).toBe(SALE);
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "false");
    expect(atgSaleHref(SALE)).toBe(SALE);
  });

  it("is the White Label home when no sale page is set", () => {
    expect(atgSaleHref(undefined)).toBe("https://auctions.lax.bid/");
  });

  it("goes through LAX sign-in to the sale's page when switched on", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    const url = new URL(atgSaleHref(SALE));
    expect(`${url.origin}${url.pathname}`).toBe("https://auth.lax.bid/account/authorise/");
    expect(url.searchParams.get("returnUrl")).toBe("/auctions/9846/laxc10004");
    expect(url.searchParams.get("tenantId")).toBe("tenant-1");
  });

  it("keeps the plain link when switched on but the tenant is not set", () => {
    vi.stubEnv("ATG_SSO_LINKS_ENABLED", "true");
    vi.stubEnv("ATG_SSO_TENANT_ID", "");
    expect(atgSaleHref(SALE)).toBe(SALE);
  });

  it("never links outside the White Label host, with sign-in on or off", () => {
    for (const flag of ["false", "true"]) {
      vi.stubEnv("ATG_SSO_LINKS_ENABLED", flag);
      const href = atgSaleHref("https://evil.example/auctions/1");
      expect(href).not.toContain("evil.example");
    }
  });
});
