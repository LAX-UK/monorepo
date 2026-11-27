import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { WhiteLabelSignInService } from "../services/white-label-sign-in/white-label-sign-in.service.js";
import { createWhiteLabelSignInRoutes } from "./white-label-sign-in.routes.js";

const INVALID_LINK_URL = "https://lax.bid/auctions-sign-in";

type Service = Pick<WhiteLabelSignInService, "authorise" | "logout">;

function app(service: Partial<Service>) {
  const rateLimited: string[] = [];
  const log = { info: vi.fn(), warn: vi.fn() };
  const hono = new Hono();
  hono.route(
    "/",
    createWhiteLabelSignInRoutes({
      service: {
        authorise: vi.fn(async () => ({ kind: "rejected" as const, reason: "tenant" as const })),
        logout: vi.fn(async () => ({ kind: "rejected" as const })),
        ...service,
      },
      rateLimit: async (c, next) => {
        rateLimited.push(c.req.path);
        await next();
      },
      log,
      invalidLinkUrl: INVALID_LINK_URL,
    }),
  );
  hono.get("/other", (c) => c.text("ok"));
  return { hono, rateLimited, log };
}

describe("white-label sign-in routes", () => {
  it("redirects with no-store and no referrer, with and without the trailing slash", async () => {
    const location = "https://secure-login.globalauctionplatform.com/signin-sso?jwt=secret-token";
    const { hono, log } = app({
      authorise: async () => ({
        kind: "redirect",
        step: "token_issued",
        subjectId: "u1",
        location,
      }),
    });
    for (const path of ["/account/authorise/", "/account/authorise"]) {
      const res = await hono.request(`${path}?tenantId=t`);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(location);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    }
    expect(JSON.stringify(log.info.mock.calls)).not.toContain("secret-token");
  });

  it("sends the person to the can't-sign-in page when Bid can't be asked", async () => {
    const location = "https://lax.bid/auctions-sign-in?reason=service_unavailable";
    const down = app({
      authorise: async () => ({ kind: "unavailable", cause: "rejected", status: 401, location }),
    });
    const res = await down.hono.request("/account/authorise/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(location);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(down.log.warn).toHaveBeenCalledWith(
      { cause: "rejected", status: 401 },
      "white_label_authorise_bidder_unavailable",
    );
  });

  it("clears the sign-in cookies before redirecting on logout", async () => {
    const { hono } = app({
      logout: async () => ({
        kind: "redirect",
        location: "https://auctions.lax.bid/",
        setCookies: ["a=; Max-Age=0", "b=; Max-Age=0"],
      }),
    });
    const res = await hono.request("/account/logout/");
    expect(res.status).toBe(302);
    expect(res.headers.getSetCookie()).toEqual(["a=; Max-Age=0", "b=; Max-Age=0"]);
  });

  it("sends a refused authorise to the invalid-link page without the rejected values", async () => {
    const { hono, log } = app({});
    const res = await hono.request("/account/authorise/?tenantId=evil&redirectUrl=https%3A%2F%2Fx");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(INVALID_LINK_URL);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(log.warn).toHaveBeenCalledWith({ reason: "tenant" }, "white_label_authorise_rejected");
  });

  it("sends a refused logout to the invalid-link page and a failed one to the retry page", async () => {
    const refused = await app({}).hono.request("/account/logout?redirectUrl=https%3A%2F%2Fx");
    expect(refused.status).toBe(302);
    expect(refused.headers.get("location")).toBe(INVALID_LINK_URL);
    const location = "https://lax.bid/auctions-sign-in/sign-out-failed?redirectUrl=x";
    const failed = app({ logout: async () => ({ kind: "failed", location }) });
    const res = await failed.hono.request("/account/logout/");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(location);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(failed.log.warn).toHaveBeenCalledWith({}, "white_label_logout_failed");
  });

  it("rate-limits and marks only its own routes", async () => {
    const { hono, rateLimited } = app({});
    await hono.request("/account/authorise/");
    const other = await hono.request("/other");
    expect(other.headers.get("cache-control")).toBeNull();
    expect(rateLimited).toEqual(["/account/authorise/"]);
  });
});
