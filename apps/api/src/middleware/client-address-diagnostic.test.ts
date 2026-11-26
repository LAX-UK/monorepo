import { createClientIpPolicy } from "@auction/http-headers/client-ip";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { mountClientAddressDiagnostic } from "./client-address-diagnostic.js";
import { createClientIpMiddleware } from "./client-ip.js";

const TOKEN = "d".repeat(32);
const SSR_TOKEN = "s".repeat(32);
const PATH = "/__diagnostics/client-address";

function appWith(token: string | undefined, log = { info: vi.fn() }) {
  const app = new Hono();
  app.use(
    "*",
    createClientIpMiddleware({
      trustedProxyCidrs: ["10.0.0.0/8"],
      trustedCloudflareProxyCidrs: [],
      serverClientIpToken: SSR_TOKEN,
    }),
  );
  if (token) {
    mountClientAddressDiagnostic(app, {
      token,
      serverClientIpToken: SSR_TOKEN,
      policy: createClientIpPolicy({ trustedProxyCidrs: ["10.0.0.0/8"] }),
      log,
    });
  }
  app.get("/other", (c) => c.json({ ok: true }));
  return { app, log };
}

const peer = (address: string) => ({ incoming: { socket: { remoteAddress: address } } });

describe("client address diagnostic (api)", () => {
  it("is absent without a setting", async () => {
    const { app } = appWith(undefined);
    expect((await app.request(PATH, { headers: { "x-lax-diagnostic-token": TOKEN } })).status).toBe(
      404,
    );
  });

  it("refuses a missing or wrong token, uncached", async () => {
    const { app } = appWith(TOKEN);
    expect((await app.request(PATH)).status).toBe(401);
    const wrong = await app.request(PATH, {
      headers: { "x-lax-diagnostic-token": "e".repeat(32) },
    });
    expect(wrong.status).toBe(401);
    expect(wrong.headers.get("cache-control")).toBe("no-store");
  });

  it("reports the peer, the proxy headers and the resolved address", async () => {
    const { app } = appWith(TOKEN);
    const res = await app.request(
      PATH,
      {
        headers: {
          "x-lax-diagnostic-token": TOKEN,
          "x-forwarded-for": "198.51.100.4, 10.1.2.3",
          "do-connecting-ip": "198.51.100.4",
        },
      },
      peer("10.1.1.1"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      remoteAddress: "10.1.1.1",
      xForwardedFor: "198.51.100.4, 10.1.2.3",
      xRealIp: null,
      cfConnectingIp: null,
      doConnectingIp: "198.51.100.4",
      resolvedClientIp: "198.51.100.4",
      remoteMatchedTrustedRanges: true,
    });
  });

  it("logs the raw peer of a web-server call without its token", async () => {
    const { app, log } = appWith(TOKEN);
    await app.request(
      "/other",
      { headers: { "x-lax-client-ip": "203.0.113.5", "x-lax-client-ip-token": SSR_TOKEN } },
      peer("10.9.8.7"),
    );
    await app.request("/other", {}, peer("10.9.8.7"));
    await app.request(
      "/other",
      { headers: { "x-lax-client-ip": "203.0.113.5", "x-lax-client-ip-token": "w".repeat(32) } },
      peer("10.9.8.7"),
    );
    await app.request(
      "/other",
      { headers: { "x-lax-client-ip": "203.0.113.5", "x-lax-client-ip-token": "short" } },
      peer("10.9.8.7"),
    );
    expect(log.info).toHaveBeenCalledTimes(1);
    expect(log.info).toHaveBeenCalledWith(
      { remoteAddress: "10.9.8.7", path: "/other" },
      "client_address_ssr_call",
    );
    expect(JSON.stringify(log.info.mock.calls)).not.toContain(SSR_TOKEN);
  });
});
