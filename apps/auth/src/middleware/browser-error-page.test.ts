import { EMPTY_HOSTED_AUTH_CAPABILITIES } from "@auction/auth";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createBrowserErrorPageMiddleware } from "./browser-error-page.js";

/** The same wiring as createAuthApp: a JSON not-found handler under the error-page middleware. */
function app() {
  const hono = new Hono();
  hono.notFound((c) => c.json({ error: "not_found" }, 404));
  hono.use("*", createBrowserErrorPageMiddleware(EMPTY_HOSTED_AUTH_CAPABILITIES));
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
