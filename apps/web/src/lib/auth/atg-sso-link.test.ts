import { Buffer } from "node:buffer";
import { AUCTIONS_SIGN_IN_AUTHORISE_PATH } from "@auction/identity-contracts/auctions-sign-in";
import { describe, expect, it } from "vitest";
// The sign-in service's own reader: a link that passes it is one the service will act on.
import { parseAuthoriseParams } from "../../../../auth/src/services/white-label-sign-in/white-label-sign-in.params";
import { atgSsoLink } from "./atg-sso-link";

const ISSUER = "https://auth.lax.bid";
const TENANT = "tenant-1";
const SALE = new URL("https://auctions.lax.bid/auctions/9846/laxc10004");

/** The settings the sign-in service runs with, built from the same issuer and tenant. */
const serviceConfig: Parameters<typeof parseAuthoriseParams>[1] = {
  signingKey: Buffer.from("test-signing-key-test-signing-key"),
  issuer: "LAX2026SSO",
  tenantId: TENANT,
  identityUrl: new URL("https://identity.example"),
  authoriseUrl: new URL(AUCTIONS_SIGN_IN_AUTHORISE_PATH, ISSUER),
  returnHosts: new Set(["auctions.lax.bid"]),
  bidOrigin: "https://lax.bid",
  tokenLifetimeSec: 1800,
};

function queryOf(link: string): Record<string, string> {
  return Object.fromEntries(new URL(link).searchParams);
}

describe("atgSsoLink", () => {
  it("points at the sign-in service's authorise address", () => {
    const url = new URL(atgSsoLink(SALE, { issuer: ISSUER, tenantId: TENANT }));
    expect(`${url.origin}${url.pathname}`).toBe("https://auth.lax.bid/account/authorise/");
  });

  it("carries the tenant, the relative callback and the sale page as a relative path", () => {
    expect(queryOf(atgSsoLink(SALE, { issuer: ISSUER, tenantId: TENANT }))).toEqual({
      tenantId: TENANT,
      redirectUrl: `/External/Callback?tenantId=${TENANT}`,
      returnUrl: "/auctions/9846/laxc10004",
    });
  });

  it("is read by the sign-in service's own parser, back to the same values", () => {
    const link = atgSsoLink(SALE, { issuer: ISSUER, tenantId: TENANT });
    expect(parseAuthoriseParams(queryOf(link), serviceConfig)).toEqual({
      ok: true,
      params: {
        tenantId: TENANT,
        redirectUrl: `/External/Callback?tenantId=${TENANT}`,
        returnUrl: "/auctions/9846/laxc10004",
      },
    });
  });

  it("is read by the parser for the site home and for a page with a query", () => {
    for (const target of [
      new URL("https://auctions.lax.bid/"),
      new URL("https://auctions.lax.bid/auctions/1/x?page=2"),
    ]) {
      const link = atgSsoLink(target, { issuer: ISSUER, tenantId: TENANT });
      expect(parseAuthoriseParams(queryOf(link), serviceConfig)).toMatchObject({ ok: true });
    }
  });

  it("is refused by the parser for another tenant", () => {
    const link = atgSsoLink(SALE, { issuer: ISSUER, tenantId: "other" });
    expect(parseAuthoriseParams(queryOf(link), serviceConfig)).toEqual({
      ok: false,
      reason: "tenant",
    });
  });
});
