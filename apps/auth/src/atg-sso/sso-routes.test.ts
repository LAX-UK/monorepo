import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { type AtgSsoConfig, loadAtgSsoConfig } from "./config.js";
import { createAtgSsoRoutes, mountAtgSsoRoutes } from "./sso-routes.js";
import { type AtgSsoService, createAtgSsoService } from "./sso-service.js";

const INVALID_LINK_URL = "https://lax.bid/auctions-sign-in";

function appWith(service: Partial<AtgSsoService>, rateLimitCalls: string[] = []) {
  const app = new Hono();
  app.route(
    "/",
    createAtgSsoRoutes({
      service: {
        authorise: vi.fn(async () => ({ kind: "rejected" as const, reason: "tenant" as const })),
        logout: vi.fn(async () => ({ kind: "rejected" as const, reason: "redirect_url" as const })),
        ...service,
      },
      rateLimit: async (c, next) => {
        rateLimitCalls.push(c.req.path);
        await next();
      },
      log: { info: vi.fn(), warn: vi.fn() },
      invalidLinkUrl: INVALID_LINK_URL,
    }),
  );
  app.get("/api/auth/other", (c) => c.text("ok"));
  return app;
}

describe("white-label sign-in routes", () => {
  it("serves authorise with and without the trailing slash", async () => {
    const authorise = vi.fn(async () => ({
      kind: "redirect" as const,
      step: "token_issued" as const,
      location: "https://identity.example.net/signin-sso?jwt=x",
    }));
    const app = appWith({ authorise });
    for (const path of ["/account/authorise/", "/account/authorise"]) {
      const res = await app.request(`${path}?tenantId=t`);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://identity.example.net/signin-sso?jwt=x");
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    }
    expect(authorise).toHaveBeenCalledWith({ tenantId: "t" }, expect.any(Headers));
  });

  it("sends a refused request to the invalid-link page without the rejected values", async () => {
    const res = await appWith({}).request(
      "/account/authorise/?tenantId=evil&redirectUrl=https%3A%2F%2Fevil.example",
    );
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(INVALID_LINK_URL);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("sends a refused sign-out to the invalid-link page", async () => {
    const res = await appWith({}).request("/account/logout/?redirectUrl=https%3A%2F%2Fevil");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(INVALID_LINK_URL);
  });

  it("clears the session cookies on sign-out before redirecting", async () => {
    const app = appWith({
      logout: async () => ({
        kind: "redirect",
        location: "https://auctions.lax.bid/",
        setCookies: ["a=; Max-Age=0", "b=; Max-Age=0"],
      }),
    });
    const res = await app.request("/account/logout/?redirectUrl=https%3A%2F%2Fauctions.lax.bid%2F");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://auctions.lax.bid/");
    expect(res.headers.getSetCookie()).toEqual(["a=; Max-Age=0", "b=; Max-Age=0"]);
  });

  it("refuses control characters (a redirect, not a 500) through the real service", async () => {
    const config = loadAtgSsoConfig({
      ATG_SSO_ENABLED: true,
      ATG_SSO_SHARED_SECRET: "0123456789abcdef0123456789abcdef", // gitleaks:allow (test fixture)
      ATG_SSO_SECRET_ENCODING: "utf8",
      ATG_SSO_ISSUER: "LAX2026SSO",
      ATG_SSO_TENANT_ID: "lax-tenant",
      ATG_SSO_IDENTITY_URL: "https://identity.example.net",
      ATG_SSO_RETURN_HOSTS: ["auctions.lax.bid"],
      OIDC_ISSUER_URL: "https://auth.lax.bid",
      WEB_ORIGIN: "https://lax.bid",
    });
    if (!config) throw new Error("expected config");
    const app = new Hono();
    mountAtgSsoRoutes(app, config, () => ({
      service: createAtgSsoService({
        config,
        sessions: { currentUserId: async () => null, signOut: async () => [] },
        accounts: { findById: async () => null },
      }),
      rateLimit: async (_c, next) => {
        await next();
      },
      log: { info: vi.fn(), warn: vi.fn() },
    }));
    for (const redirectUrl of [
      "https://evil.example\t/",
      "https://evil.example\\@auctions.lax.bid/",
    ]) {
      const res = await app.request(
        `/account/logout/?${new URLSearchParams({ redirectUrl }).toString()}`,
      );
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe("https://lax.bid/auctions-sign-in");
    }
    const ok = await app.request(
      `/account/logout/?${new URLSearchParams({ redirectUrl: "https://auctions.lax.bid/\n" }).toString()}`,
    );
    expect(ok.status).toBe(302);
    expect(ok.headers.get("location")).toBe("https://auctions.lax.bid/");
    const authorise = await app.request(
      `/account/authorise/?${new URLSearchParams({
        tenantId: "lax-tenant",
        redirectUrl: "https://auth.lax.bid/account/authorise/",
        returnUrl: "https://evil.example\t/",
      }).toString()}`,
    );
    expect(authorise.status).toBe(302);
    expect(authorise.headers.get("location")).toBe("https://lax.bid/auctions-sign-in");
  });

  it("sends the service's clearing cookies with the redirect to sign in", async () => {
    const app = appWith({
      authorise: async () => ({
        kind: "redirect",
        step: "sign_in_required",
        location: "https://lax.bid/login",
        setCookies: ["a=; Max-Age=0", "b=; Max-Age=0"],
      }),
    });
    const res = await app.request("/account/authorise/");
    expect(res.status).toBe(302);
    expect(res.headers.getSetCookie()).toEqual(["a=; Max-Age=0", "b=; Max-Age=0"]);
  });

  it("rate-limits only its own routes", async () => {
    const calls: string[] = [];
    const app = appWith({}, calls);
    await app.request("/account/authorise/");
    const other = await app.request("/api/auth/other");
    expect(other.status).toBe(200);
    expect(other.headers.get("cache-control")).toBeNull();
    expect(calls).toEqual(["/account/authorise/"]);
  });

  it("is not mounted when the feature is off, so both routes 404", async () => {
    const build = vi.fn();
    const app = new Hono();
    mountAtgSsoRoutes(app, null, build);
    expect(build).not.toHaveBeenCalled();
    expect((await app.request("/account/authorise/")).status).toBe(404);
    expect((await app.request("/account/logout/")).status).toBe(404);
  });

  it("is mounted when configured", async () => {
    const app = new Hono();
    const config = { tenantId: "t", webOrigin: "https://lax.bid" } as unknown as AtgSsoConfig;
    mountAtgSsoRoutes(app, config, () => ({
      service: {
        authorise: async () => ({ kind: "rejected", reason: "tenant" }),
        logout: async () => ({ kind: "rejected", reason: "redirect_url" }),
      },
      rateLimit: async (_c, next) => {
        await next();
      },
      log: { info: vi.fn(), warn: vi.fn() },
    }));
    const res = await app.request("/account/authorise/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(INVALID_LINK_URL);
  });
});
