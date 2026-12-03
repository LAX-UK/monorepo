import { describe, expect, it } from "vitest";
import {
  bidSessionCookieUsesSecureTransport,
  getBidSessionCookieName,
  parseBidSessionId,
  readBidSessionIdFromStore,
  readableBidSessionCookieNames,
} from "./session-cookie.server";

const validSessionId = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklm0123";
const legacySessionId = "1111111111111111111111111111111111111111111";

describe("parseBidSessionId", () => {
  it("accepts base64url session ids", () => {
    expect(parseBidSessionId(validSessionId)).toBe(validSessionId);
  });

  it("rejects malformed ids", () => {
    expect(parseBidSessionId("too-short")).toBeNull();
    expect(parseBidSessionId(null)).toBeNull();
  });
});

describe("readBidSessionIdFromStore", () => {
  const storeOf = (cookies: Record<string, string>) => ({
    get: (name: string) => (name in cookies ? { value: cookies[name] as string } : undefined),
  });

  it("reads the __Host- cookie over HTTPS", () => {
    const store = storeOf({ "__Host-lax-bid-session": validSessionId });
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "production" })).toBe(validSessionId);
  });

  it("ignores the plain cookie name over HTTPS", () => {
    const store = storeOf({ "lax-bid-session": legacySessionId });
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "production" })).toBeNull();
  });

  it("uses the __Host- cookie over HTTPS when both names are present", () => {
    const store = storeOf({
      "lax-bid-session": legacySessionId,
      "__Host-lax-bid-session": validSessionId,
    });
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "production" })).toBe(validSessionId);
  });

  it("does not fall back to the plain name when the __Host- value is malformed", () => {
    const store = storeOf({
      "lax-bid-session": legacySessionId,
      "__Host-lax-bid-session": "not-a-session-id",
    });
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "production" })).toBeNull();
  });

  it("reads the plain cookie name when HTTP cookies are allowed", () => {
    const store = storeOf({
      "lax-bid-session": legacySessionId,
      "__Host-lax-bid-session": validSessionId,
    });
    expect(
      readBidSessionIdFromStore(store, { NODE_ENV: "production", ALLOW_HTTP_COOKIES: "true" }),
    ).toBe(legacySessionId);
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "development" })).toBe(legacySessionId);
  });

  it("keeps the local dev/test fallback to the __Host- name", () => {
    const store = storeOf({ "__Host-lax-bid-session": validSessionId });
    expect(readBidSessionIdFromStore(store, { NODE_ENV: "test" })).toBe(validSessionId);
  });
});

describe("readableBidSessionCookieNames", () => {
  it("is only the __Host- cookie over HTTPS", () => {
    expect(readableBidSessionCookieNames({ NODE_ENV: "production" })).toEqual([
      "__Host-lax-bid-session",
    ]);
  });

  it("prefers the plain name for non-HTTPS local dev/test", () => {
    expect(readableBidSessionCookieNames({ NODE_ENV: "development" })).toEqual([
      "lax-bid-session",
      "__Host-lax-bid-session",
    ]);
  });
});

describe("bidSessionCookieUsesSecureTransport", () => {
  it("uses secure __Host cookies in production by default", () => {
    expect(bidSessionCookieUsesSecureTransport({ NODE_ENV: "production" })).toBe(true);
  });

  it("allows HTTP localhost e2e when ALLOW_HTTP_COOKIES is true", () => {
    expect(
      bidSessionCookieUsesSecureTransport({
        NODE_ENV: "production",
        ALLOW_HTTP_COOKIES: "true",
      }),
    ).toBe(false);
  });

  it("uses non-secure cookies outside production", () => {
    expect(bidSessionCookieUsesSecureTransport({ NODE_ENV: "development" })).toBe(false);
  });
});

describe("getBidSessionCookieName", () => {
  it("resolves the cookie name from runtime env", () => {
    expect(
      getBidSessionCookieName({
        NODE_ENV: "production",
        ALLOW_HTTP_COOKIES: "true",
      }),
    ).toBe("lax-bid-session");
    expect(getBidSessionCookieName({ NODE_ENV: "production" })).toBe("__Host-lax-bid-session");
  });
});
