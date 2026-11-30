import { describe, expect, it } from "vitest";
import { parseDeliveryOriginOverrides, resolveDeliveryUrl } from "./delivery-origin-overrides.js";

const overrides = new Map([
  ["https://lax.bid", "http://web:3000"],
  ["https://account.lax.bid", "http://account:3040"],
  ["https://lax.bid:8443", "https://web-tls:3443"],
]);

describe("resolveDeliveryUrl", () => {
  it("replaces an exactly matching origin and keeps path and query", () => {
    expect(resolveDeliveryUrl("https://lax.bid/api/logout?x=1&y=2", overrides)).toBe(
      "http://web:3000/api/logout?x=1&y=2",
    );
    expect(resolveDeliveryUrl("https://account.lax.bid/hooks/ssf", overrides)).toBe(
      "http://account:3040/hooks/ssf",
    );
  });

  it("can rewrite to an https origin on another port", () => {
    expect(resolveDeliveryUrl("https://lax.bid:8443/a", overrides)).toBe("https://web-tls:3443/a");
  });

  it("leaves other hosts unchanged", () => {
    expect(resolveDeliveryUrl("https://shop.lax.bid/x", overrides)).toBe("https://shop.lax.bid/x");
    expect(resolveDeliveryUrl("https://lax.bid.evil.example/x", overrides)).toBe(
      "https://lax.bid.evil.example/x",
    );
  });

  it("leaves a port or scheme mismatch unchanged", () => {
    expect(resolveDeliveryUrl("https://lax.bid:9443/x", overrides)).toBe("https://lax.bid:9443/x");
    expect(resolveDeliveryUrl("http://lax.bid/x", overrides)).toBe("http://lax.bid/x");
  });

  it("cannot be redirected to another host by a double-slash path", () => {
    expect(resolveDeliveryUrl("https://lax.bid//evil.example/x", overrides)).toBe(
      "http://web:3000//evil.example/x",
    );
  });

  it("returns everything unchanged without overrides or for an unparseable endpoint", () => {
    expect(resolveDeliveryUrl("https://lax.bid/x", new Map())).toBe("https://lax.bid/x");
    expect(resolveDeliveryUrl("not a url", overrides)).toBe("not a url");
  });
});

describe("parseDeliveryOriginOverrides", () => {
  it.each([undefined, "", "  ,  "])("treats %j as no overrides", (raw) => {
    expect(parseDeliveryOriginOverrides(raw)).toEqual({ ok: true, overrides: new Map() });
  });

  it("parses comma-separated pairs, trimming spaces", () => {
    const result = parseDeliveryOriginOverrides(
      " https://lax.bid=http://web:3000 , https://api.lax.bid = http://api:3001 ",
    );
    expect(result).toEqual({
      ok: true,
      overrides: new Map([
        ["https://lax.bid", "http://web:3000"],
        ["https://api.lax.bid", "http://api:3001"],
      ]),
    });
  });

  it.each([
    "https://lax.bid",
    "=http://web:3000",
    "https://lax.bid=",
    "http://lax.bid=http://web:3000",
    "https://lax.bid/=http://web:3000",
    "https://lax.bid/path=http://web:3000",
    "https://lax.bid:443=http://web:3000",
    "https://lax.bid=http://web:3000/path",
    "https://lax.bid=http://web:3000/",
    "https://lax.bid=ftp://web",
    "lax.bid=web",
  ])("rejects %j", (raw) => {
    expect(parseDeliveryOriginOverrides(raw).ok).toBe(false);
  });

  it("rejects a repeated key", () => {
    const result = parseDeliveryOriginOverrides(
      "https://lax.bid=http://web:3000,https://lax.bid=http://other:3000",
    );
    expect(result).toEqual({ ok: false, errors: ["https://lax.bid is listed more than once"] });
  });
});
