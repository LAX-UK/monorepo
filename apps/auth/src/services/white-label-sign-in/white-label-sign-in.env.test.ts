import { describe, expect, it } from "vitest";
import { z } from "zod";
import { loadAtgSsoConfig } from "./white-label-sign-in.config.js";
import { atgSsoEnvShape, refineAtgSsoEnv } from "./white-label-sign-in.env.js";

const schema = z.object(atgSsoEnvShape).superRefine(refineAtgSsoEnv);

const enabled = {
  ATG_SSO_ENABLED: "true",
  ATG_SSO_SHARED_SECRET: "0123456789abcdef0123456789abcdef", // gitleaks:allow (test fixture)
  ATG_SSO_ISSUER: "LAX2026SSO",
  ATG_SSO_TENANT_ID: "lax-tenant",
  ATG_SSO_IDENTITY_URL: "https://identity.example.net",
};

function issues(input: Record<string, string>): string[] {
  const r = schema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe("ATG SSO env", () => {
  it("is off by default and needs nothing", () => {
    const r = schema.parse({});
    expect(r.ATG_SSO_ENABLED).toBe(false);
    expect(
      loadAtgSsoConfig({
        ...r,
        OIDC_ISSUER_URL: "https://auth.lax.bid",
        WEB_ORIGIN: "https://lax.bid",
      }),
    ).toBeNull();
  });

  it("requires the secret, issuer, tenant and identity URL when on", () => {
    expect(issues({ ATG_SSO_ENABLED: "true" })).toEqual([
      "ATG_SSO_SHARED_SECRET is required when ATG_SSO_ENABLED=true",
      "ATG_SSO_ISSUER is required when ATG_SSO_ENABLED=true",
      "ATG_SSO_TENANT_ID is required when ATG_SSO_ENABLED=true",
      "ATG_SSO_IDENTITY_URL is required when ATG_SSO_ENABLED=true",
    ]);
  });

  it("requires an https identity URL", () => {
    expect(issues({ ...enabled, ATG_SSO_IDENTITY_URL: "http://identity.example.net" })).toEqual([
      "ATG_SSO_IDENTITY_URL must use https",
    ]);
  });

  it("rejects a short secret and a non-hex secret in hex mode", () => {
    expect(issues({ ...enabled, ATG_SSO_SHARED_SECRET: "short" })).toEqual([
      "ATG_SSO_SHARED_SECRET must be at least 16 bytes",
    ]);
    expect(
      issues({
        ...enabled,
        ATG_SSO_SECRET_ENCODING: "hex",
        ATG_SSO_SHARED_SECRET: "zz".repeat(20),
      }),
    ).toEqual(["ATG_SSO_SHARED_SECRET must be hex when ATG_SSO_SECRET_ENCODING=hex"]);
  });

  it("builds the config with the default white-label host", () => {
    const parsed = schema.parse(enabled);
    const config = loadAtgSsoConfig({
      ...parsed,
      OIDC_ISSUER_URL: "https://auth.lax.bid",
      WEB_ORIGIN: "https://lax.bid/",
    });
    expect(config?.authoriseUrl.toString()).toBe("https://auth.lax.bid/account/authorise/");
    expect(config?.bidOrigin).toBe("https://lax.bid");
    expect([...(config?.returnHosts ?? [])]).toEqual(["auctions.lax.bid"]);
    expect(config?.signingKey.toString("utf8")).toBe(enabled.ATG_SSO_SHARED_SECRET);
  });

  it("reads a comma-separated host list", () => {
    const parsed = schema.parse({
      ...enabled,
      ATG_SSO_RETURN_HOSTS: "auctions.lax.bid, St-Sso-Wl.atgdemo.net",
    });
    expect(parsed.ATG_SSO_RETURN_HOSTS).toEqual(["auctions.lax.bid", "st-sso-wl.atgdemo.net"]);
  });
});
