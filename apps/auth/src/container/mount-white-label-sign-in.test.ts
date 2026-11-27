import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { parseAuthEnv } from "../env.js";
import { mountWhiteLabelSignIn } from "./mount-white-label-sign-in.js";

const base = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://localhost/auction",
  BETTER_AUTH_SECRET: "development-secret",
};

function mount(extra: Record<string, string>) {
  const app = new Hono();
  mountWhiteLabelSignIn(app, {
    env: parseAuthEnv({ ...base, ...extra }),
    db: {} as never,
    auth: { api: { getSession: vi.fn(async () => null) } } as never,
    authHandler: vi.fn(),
    signOut: { end: vi.fn() },
    readTwoFactorRequirement: vi.fn(async () => ({ required: false, sources: [] })),
    isStaff: vi.fn(async () => false),
    rateLimit: async (_c, next) => {
      await next();
    },
    log: { child: () => ({ info: vi.fn(), warn: vi.fn() }) } as never,
  });
  return app;
}

describe("mountWhiteLabelSignIn", () => {
  it("mounts nothing while ATG_SSO_ENABLED is off: both routes 404", async () => {
    const app = mount({});
    expect((await app.request("/account/authorise/")).status).toBe(404);
    expect((await app.request("/account/logout/")).status).toBe(404);
  });

  it("mounts both routes when configured", async () => {
    const app = mount({
      ATG_SSO_ENABLED: "true",
      ATG_SSO_SHARED_SECRET: "0123456789abcdef0123456789abcdef", // gitleaks:allow (test fixture)
      ATG_SSO_ISSUER: "LAX2026SSO",
      ATG_SSO_TENANT_ID: "auctions.lax.bid",
      ATG_SSO_IDENTITY_URL: "https://secure-login.globalauctionplatform.com",
      IDENTITY_MACHINE_CLIENT_ID: "auth-service",
      IDENTITY_MACHINE_CLIENT_SECRET: "m".repeat(32),
    });
    const refused = await app.request("/account/authorise/");
    expect(refused.status).toBe(302);
    expect(refused.headers.get("location")).toMatch(/\/auctions-sign-in$/);
    const signedOut = await app.request(
      `/account/authorise/?${new URLSearchParams({
        tenantId: "auctions.lax.bid",
        redirectUrl: "http://localhost:3003/account/authorise/",
        returnUrl: "https://auctions.lax.bid/",
      }).toString()}`,
    );
    expect(signedOut.status).toBe(302);
    expect(signedOut.headers.get("location")).toMatch(/\/auctions-sign-in\?.+/);
    expect(
      (await app.request("/account/logout/?redirectUrl=https%3A%2F%2Fauctions.lax.bid%2F")).status,
    ).toBe(302);
  });
});
