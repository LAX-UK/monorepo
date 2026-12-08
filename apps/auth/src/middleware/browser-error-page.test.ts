import type { HostedAuthCapabilities } from "@auction/auth";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createBrowserErrorPageMiddleware } from "./browser-error-page.js";

const CAPABILITIES: HostedAuthCapabilities = {
  googleEnabled: false,
  appleEnabled: false,
  phoneEnabled: false,
  turnstileSiteKey: null,
  shopOrigin: "http://localhost:3020",
  artOrigin: "http://localhost:3050",
  shopAdminOrigin: "http://localhost:3030",
  bidOrigin: "http://localhost:3000",
  emailFirst: true,
  requireEmailVerification: true,
};

/** The same wiring as createAuthApp: a JSON not-found handler under the error-page middleware. */
function app() {
  const hono = new Hono();
  hono.notFound((c) => c.json({ error: "not_found" }, 404));
  hono.use("*", createBrowserErrorPageMiddleware(CAPABILITIES));
  return hono;
}

describe("browser error page for unknown paths", () => {
  it("shows the branded 404 page to a browser navigation", async () => {
    const res = await app().request("/no-such-page", {
      headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-mode": "navigate" },
    });
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("We can’t find that page");
  });

  it("keeps JSON for API callers", async () => {
    const res = await app().request("/no-such-page", { headers: { accept: "application/json" } });
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
