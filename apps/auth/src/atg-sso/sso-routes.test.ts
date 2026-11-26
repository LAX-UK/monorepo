import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { AtgSsoConfig } from "./config.js";
import { createAtgSsoRoutes, mountAtgSsoRoutes } from "./sso-routes.js";
import type { AtgSsoService } from "./sso-service.js";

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

  it("answers a refused request with 400 and no redirect", async () => {
    const res = await appWith({}).request("/account/authorise/");
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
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
    const config = { tenantId: "t" } as unknown as AtgSsoConfig;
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
    expect((await app.request("/account/authorise/")).status).toBe(400);
  });
});
