import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createWhiteLabelSignInRoutes } from "./white-label-sign-in.routes.js";

function app(
  opts: { session?: { subjectId: string; sessionId: string } | null; endOk?: boolean } = {},
) {
  const end = vi.fn(async (_current: unknown, endRecord: () => Promise<Response>) => {
    await endRecord();
    return new Response(JSON.stringify({ success: opts.endOk !== false }), {
      status: opts.endOk === false ? 500 : 200,
      headers: { "set-cookie": "__Secure-session=; Max-Age=0" },
    });
  });
  const authHandler = vi.fn(async (_request: Request) => new Response("{}", { status: 200 }));
  const rateLimited: string[] = [];
  const hono = new Hono();
  hono.route(
    "/",
    createWhiteLabelSignInRoutes({
      webOrigin: "https://lax.bid",
      logoutHosts: new Set(["auctions.lax.bid", "identity.example.net"]),
      rateLimit: async (c, next) => {
        rateLimited.push(c.req.path);
        await next();
      },
      authHandler,
      signOutUrl: "https://auth.lax.bid/api/auth/sign-out",
      currentSession: async () =>
        opts.session === undefined ? { subjectId: "u1", sessionId: "s1" } : opts.session,
      signOut: { end },
    }),
  );
  hono.get("/other", (c) => c.text("ok"));
  return { hono, end, authHandler, rateLimited };
}

const query = new URLSearchParams({
  tenantId: "lax-tenant",
  redirectUrl: "https://auth.lax.bid/account/authorise/",
  returnUrl: "https://auctions.lax.bid/auctions/1",
}).toString();

describe("GET /account/authorise/", () => {
  it("forwards the request to Bid unchanged, with and without the trailing slash", async () => {
    const { hono, rateLimited } = app();
    for (const path of ["/account/authorise/", "/account/authorise"]) {
      const res = await hono.request(`${path}?${query}&extra=dropped`);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(`https://lax.bid/auctions-sign-in?${query}`);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(rateLimited).toHaveLength(2);
  });

  it("refuses an incomplete request", async () => {
    const { hono } = app();
    const res = await hono.request("/account/authorise/?tenantId=x");
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
  });

  it("leaves other routes alone", async () => {
    const { hono, rateLimited } = app();
    const res = await hono.request("/other");
    expect(res.headers.get("cache-control")).toBeNull();
    expect(rateLimited).toEqual([]);
  });
});

describe("GET /account/logout/", () => {
  const sameSite = { "sec-fetch-site": "same-site" };
  const logout = (redirectUrl: string) =>
    `/account/logout/?${new URLSearchParams({ redirectUrl }).toString()}`;

  it("ends this browser's sign-in and returns to the site", async () => {
    const { hono, end, authHandler } = app();
    const res = await hono.request(logout("https://auctions.lax.bid/"), { headers: sameSite });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://auctions.lax.bid/");
    expect(res.headers.getSetCookie()).toEqual(["__Secure-session=; Max-Age=0"]);
    expect(end).toHaveBeenCalledWith({ subjectId: "u1", sessionId: "s1" }, expect.any(Function));
    const signOutCall = authHandler.mock.calls[0]?.[0] as Request;
    expect(signOutCall.url).toBe("https://auth.lax.bid/api/auth/sign-out");
    expect(signOutCall.method).toBe("POST");
  });

  it("just returns when nobody is signed in", async () => {
    const { hono, end } = app({ session: null });
    const res = await hono.request(logout("https://identity.example.net/done"), {
      headers: sameSite,
    });
    expect(res.status).toBe(302);
    expect(end).not.toHaveBeenCalled();
  });

  it.each([
    "https://evil.example/",
    "http://auctions.lax.bid/",
    "https://auctions.lax.bid.evil.example/",
    "https://auctions.lax.bid:8443/",
  ])("refuses to return to %s and signs nobody out", async (target) => {
    const { hono, end } = app();
    const res = await hono.request(logout(target), { headers: sameSite });
    expect(res.status).toBe(400);
    expect(end).not.toHaveBeenCalled();
  });

  it("redirects to the parsed address, and answers 400 for disguised ones", async () => {
    const { hono } = app();
    const ok = await hono.request(logout("https://auctions.lax.bid/\tsigned\n-out"), {
      headers: sameSite,
    });
    expect(ok.status).toBe(302);
    expect(ok.headers.get("location")).toBe("https://auctions.lax.bid/signed-out");
    for (const target of ["https://evil.example\t/", "https://evil.example\\@auctions.lax.bid/"]) {
      const res = await hono.request(logout(target), { headers: sameSite });
      expect(res.status).toBe(400);
    }
  });

  it("refuses a cross-site request", async () => {
    const { hono, end } = app();
    const res = await hono.request(logout("https://auctions.lax.bid/"), {
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(res.status).toBe(400);
    expect(end).not.toHaveBeenCalled();
  });

  it("accepts an older browser coming from the white-label site", async () => {
    const { hono, end } = app();
    const res = await hono.request(logout("https://auctions.lax.bid/"), {
      headers: { referer: "https://auctions.lax.bid/my-account" },
    });
    expect(res.status).toBe(302);
    expect(end).toHaveBeenCalledOnce();
  });

  it("stays put when the sign-out fails", async () => {
    const { hono } = app({ endOk: false });
    const res = await hono.request(logout("https://auctions.lax.bid/"), { headers: sameSite });
    expect(res.status).toBe(502);
    expect(res.headers.get("location")).toBeNull();
  });
});
