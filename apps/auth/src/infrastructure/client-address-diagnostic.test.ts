import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { mountClientAddressDiagnostic } from "./client-address-diagnostic.js";

const TOKEN = "d".repeat(32);

function appWith(token: string | undefined) {
  const app = new Hono();
  if (token) {
    mountClientAddressDiagnostic(app, {
      token,
      clientIp: () => "203.0.113.9",
      isTrustedProxy: () => true,
    });
  }
  return app;
}

describe("client address diagnostic route", () => {
  it("is absent without a setting", async () => {
    const res = await appWith(undefined).request("/__diagnostics/client-address", {
      headers: { "x-lax-diagnostic-token": TOKEN },
    });
    expect(res.status).toBe(404);
  });

  it("refuses a missing or wrong token", async () => {
    const app = appWith(TOKEN);
    expect((await app.request("/__diagnostics/client-address")).status).toBe(401);
    const wrong = await app.request("/__diagnostics/client-address", {
      headers: { "x-lax-diagnostic-token": "e".repeat(32) },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("cache-control")).toBe("no-store");
  });

  it("reports the headers and the resolved address, uncached", async () => {
    const res = await appWith(TOKEN).request("/__diagnostics/client-address", {
      headers: {
        "x-lax-diagnostic-token": TOKEN,
        "x-forwarded-for": "198.51.100.4, 10.0.0.2",
        "cf-connecting-ip": "198.51.100.4",
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      remoteAddress: null,
      xForwardedFor: "198.51.100.4, 10.0.0.2",
      xRealIp: null,
      cfConnectingIp: "198.51.100.4",
      doConnectingIp: null,
      resolvedClientIp: "203.0.113.9",
      remoteMatchedTrustedRanges: false,
    });
  });
});
