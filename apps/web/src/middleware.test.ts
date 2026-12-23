import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "./middleware";

function requestFor(host: string, pathname: string): NextRequest {
  return new NextRequest(new URL(`https://${host}${pathname}`));
}

async function redirectLocation(response: Response): Promise<string | null> {
  if (response.status < 300 || response.status >= 400) return null;
  return response.headers.get("location");
}

describe("middleware org module redirects", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    "/onboarding/organisation",
    "/onboarding/organisation/step-1",
    "/organisations/invitations",
    "/organisations/invitations/abc",
    "/organisation/documents",
    "/organisation",
    "/organisation/members",
  ])("does not redirect %s on lax.bid (org module launched)", async (pathname) => {
    const response = await middleware(requestFor("lax.bid", pathname));
    expect(response.status).toBe(200);
    expect(await redirectLocation(response)).toBeNull();
  });

  it.each([
    "/onboarding/organisation",
    "/organisations/invitations/abc",
    "/organisation/documents",
    "/organisation",
  ])("redirects %s when NEXT_PUBLIC_FORCE_ORG_MODULE=hidden (kill switch)", async (pathname) => {
    vi.stubEnv("NEXT_PUBLIC_FORCE_ORG_MODULE", "hidden");
    const response = await middleware(requestFor("lax.bid", pathname));
    expect(response.status).toBe(307);
    expect(await redirectLocation(response)).toBe("https://lax.bid/organisations");
  });

  it("does not redirect /organisations hub when kill switch is on", async () => {
    vi.stubEnv("NEXT_PUBLIC_FORCE_ORG_MODULE", "hidden");
    const response = await middleware(requestFor("lax.bid", "/organisations"));
    expect(response.status).toBe(200);
    expect(await redirectLocation(response)).toBeNull();
  });

  it.each([
    "/onboarding/organisation",
    "/organisations/invitations/abc",
    "/organisation/documents",
  ])("does not redirect %s on test.lax.bid", async (pathname) => {
    const response = await middleware(requestFor("test.lax.bid", pathname));
    expect(response.status).toBe(200);
    expect(await redirectLocation(response)).toBeNull();
  });

  it.each([
    "/onboarding/organisation",
    "/organisations/invitations/abc",
    "/organisation/documents",
  ])("does not redirect %s on localhost", async (pathname) => {
    const response = await middleware(requestFor("localhost:3000", pathname));
    expect(response.status).toBe(200);
    expect(await redirectLocation(response)).toBeNull();
  });
});

describe("middleware request path headers", () => {
  it("passes the admin page and its query on, so sign-in can return to it", async () => {
    const response = await middleware(requestFor("lax.bid", "/admin/lots?status=draft"));
    expect(response.headers.get("x-middleware-request-x-pathname")).toBe("/admin/lots");
    expect(response.headers.get("x-middleware-request-x-search")).toBe("?status=draft");
  });

  it("does not pass the path on for public pages", async () => {
    const response = await middleware(requestFor("lax.bid", "/lots"));
    expect(response.headers.get("x-middleware-request-x-pathname")).toBeNull();
  });
});

describe("middleware archive redirect", () => {
  it("moves the old archive to the Lots view with a permanent redirect, keeping its filters", async () => {
    const response = await middleware(requestFor("lax.bid", "/archive?year=2026&sort=recent"));
    expect(response.status).toBe(301);
    expect(await redirectLocation(response)).toBe(
      "https://lax.bid/results?view=lots&year=2026&sort=recent",
    );
  });
});

describe("middleware sign-in error landing", () => {
  function loginLanding(query: string): NextRequest {
    return new NextRequest(new URL(`https://lax.bid/login?${query}`), {
      headers: { cookie: "__Host-lax-bid-session=pending-session; lax-theme=light" },
    });
  }

  function sessionCookieWrites(response: Response): string[] {
    return response.headers
      .getSetCookie()
      .filter((cookie) => /^(?:__Host-)?lax-bid-session=/.test(cookie));
  }

  it("keeps the session cookie of a sign-in left under way by an unmatched callback", async () => {
    const response = await middleware(
      loginLanding("error=oidc_callback&next=%2Fhome&sign_in=kept"),
    );

    // The error page renders; no hop through post-login, which would end the sign-in.
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(sessionCookieWrites(response)).toEqual([]);
  });

  it("keeps the flag on a re-sign-in landing too", async () => {
    const response = await middleware(
      loginLanding("error=oidc_callback&next=%2Fhome&intent=reauth&sign_in=kept"),
    );

    expect(response.status).toBe(200);
    expect(sessionCookieWrites(response)).toEqual([]);
  });

  it("still sends other sign-in error landings with a session cookie through post-login", async () => {
    const response = await middleware(loginLanding("error=oidc_callback&next=%2Fhome"));

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe("/auth/post-login");
  });
});

describe("middleware page security headers", () => {
  it("keeps the page policy: no framing, nonce'd scripts, nosniff", async () => {
    const response = await middleware(requestFor("lax.bid", "/"));
    const csp =
      response.headers.get("content-security-policy") ??
      response.headers.get("content-security-policy-report-only") ??
      "";

    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  });
});

describe("middleware one-click unsubscribe", () => {
  it("sends a POST to an older unsubscribe link to the handler, keeping the token", async () => {
    const response = await middleware(
      new NextRequest(new URL("https://lax.bid/unsubscribe?t=abc.def"), { method: "POST" }),
    );
    expect(response.headers.get("x-middleware-rewrite")).toBe(
      "https://lax.bid/unsubscribe/one-click?t=abc.def",
    );
  });

  it("leaves a GET of the page alone", async () => {
    const response = await middleware(requestFor("lax.bid", "/unsubscribe?t=abc.def"));
    expect(response.headers.get("x-middleware-rewrite")).toBeNull();
  });
});
