import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const admitStart = vi.fn(
  async (_headers: unknown, _kind?: string) => ({ allowed: true }) as unknown,
);
vi.mock("@/lib/bff/visitor-sign-in-limit.server", () => ({ bidVisitorSignIn: { admitStart } }));
vi.mock("@/lib/bff/public-origin-url.server", () => ({
  resolvePublicOriginUrl: (path: string) => `https://lax.bid${path}`,
}));
vi.mock("@/lib/bff/redis.server", () => ({
  getBffRedis: () => ({}),
}));
vi.mock("@/lib/bff/session-store.server", () => ({
  BidBffSessionStore: class {
    read = vi.fn();
    createPending = vi.fn();
  },
}));
vi.mock("@/lib/bff/session-cookie.server", () => ({
  readBidSessionId: vi.fn(),
  setBidSessionCookie: vi.fn(),
  clearBidSessionCookie: vi.fn(),
}));
vi.mock("@/lib/bff/oidc.server", () => ({
  buildAuthorizationUrl: vi.fn(() => "https://auth.example/authorize"),
  createLoginProof: vi.fn(() => ({
    state: "state",
    nonce: "nonce",
    codeVerifier: "verifier",
  })),
}));
vi.mock("@/lib/bff/auth-entry-intent.server", () => ({
  resolveHostedAuthEntry: vi.fn(() => ({ nextPath: "/home" })),
  authorizeParamsForEntry: vi.fn(() => ({})),
  pendingIntentForStorage: vi.fn(() => undefined),
}));

const { startBidAuthorization } = await import("./start-bid-authorization.server");
const { buildAuthorizationUrl } = await import("@/lib/bff/oidc.server");

describe("startBidAuthorization", () => {
  it("returns 204 without side effects for prefetch/RSC requests", async () => {
    const request = new NextRequest("https://lax.bid/api/auth/login", {
      headers: { "next-router-prefetch": "1", rsc: "1" },
    });
    const response = await startBidAuthorization({ request });
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("lets a silent probe that is over budget fall back to the page, as a guest, with a quiet period", async () => {
    admitStart.mockResolvedValueOnce({ allowed: false, retryAfterSec: 30 });
    const request = new NextRequest("https://lax.bid/api/auth/sso-probe");
    const response = await startBidAuthorization({
      request,
      nextPath: "/sales",
      entryIntent: "silent",
      prompt: "none",
    });
    expect(admitStart).toHaveBeenLastCalledWith(expect.anything(), "silent");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://lax.bid/sales");
    expect(response.headers.get("set-cookie")).toContain("quiet");
  });

  it("passes the visitor's chosen theme to hosted sign-in, and nothing when there is none", async () => {
    const withTheme = new NextRequest("https://lax.bid/api/auth/login", {
      headers: { cookie: "lax_theme=dark" },
    });
    await startBidAuthorization({ request: withTheme });
    expect(buildAuthorizationUrl).toHaveBeenLastCalledWith(
      expect.objectContaining({ theme: "dark" }),
    );
    await startBidAuthorization({
      request: new NextRequest("https://lax.bid/api/auth/login"),
    });
    expect(buildAuthorizationUrl).toHaveBeenLastCalledWith(
      expect.objectContaining({ theme: null }),
    );
  });
});
