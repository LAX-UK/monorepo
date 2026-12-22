import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({}),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/bff/session-cookie.server", () => ({ readBidSessionIdFromStore: () => null }));
vi.mock("@/lib/bff/token-service.server", () => ({ BidBffTokenService: class {} }));
vi.mock("@/lib/bff/config.server", () => ({ BID_API_AUDIENCE: "bid-api" }));
vi.mock("@/lib/data/http/session.server", () => ({ getServerSessionUser: async () => null }));
vi.mock("@/lib/legal-entity/acting-context.server", () => ({
  getActingLegalEntityHeader: async () => ({}),
  viewSessionCookieForRequest: async () => null,
}));

const { withConsent } = await import("./server-request-headers");

const snapshot = (marketing: boolean) => ({
  v: 1 as const,
  ts: "2026-12-01T10:00:00.000Z",
  necessary: true as const,
  analytics: true,
  marketing,
  marketingOffered: true as const,
});

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true"));
afterEach(() => vi.unstubAllEnvs());

describe("withConsent", () => {
  it("adds the consent details and Meta cookies with Marketing on", () => {
    const headers = new Headers();
    withConsent(snapshot(true), { fbp: "fb.1.1700000000000.123", fbc: "fb.1.1700000000000.456" })(
      headers,
    );
    expect(headers.get("x-lax-consent-marketing")).toBe("1");
    expect(JSON.parse(headers.get("x-lax-consent-meta") ?? "")).toEqual({
      v: 1,
      ts: "2026-12-01T10:00:00.000Z",
      offered: true,
    });
    expect(JSON.parse(headers.get("x-lax-meta-click-ids") ?? "")).toEqual({
      fbp: "fb.1.1700000000000.123",
      fbc: "fb.1.1700000000000.456",
    });
  });

  it("adds neither header with Marketing off", () => {
    const headers = new Headers();
    withConsent(snapshot(false), { fbp: "fb.1.1700000000000.123" })(headers);
    expect(headers.get("x-lax-consent-marketing")).toBe("0");
    expect(headers.has("x-lax-consent-meta")).toBe(false);
    expect(headers.has("x-lax-meta-click-ids")).toBe(false);
  });

  it("adds neither header while Marketing is not offered", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "false");
    const headers = new Headers();
    withConsent(snapshot(true), { fbp: "fb.1.1700000000000.123" })(headers);
    expect(headers.get("x-lax-consent-marketing")).toBe("0");
    expect(headers.has("x-lax-consent-meta")).toBe(false);
    expect(headers.has("x-lax-meta-click-ids")).toBe(false);
  });

  it("adds the consent details alone when the Meta cookies are missing", () => {
    const headers = new Headers();
    withConsent(snapshot(true))(headers);
    expect(headers.has("x-lax-consent-meta")).toBe(true);
    expect(headers.has("x-lax-meta-click-ids")).toBe(false);
  });

  it("adds nothing without a cookie", () => {
    const headers = new Headers();
    withConsent(null, { fbp: "fb.1.1700000000000.123" })(headers);
    expect([...headers]).toEqual([]);
  });
});
