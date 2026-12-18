import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createOidcPromptCookieNameMiddleware } from "./oidc-prompt-cookie-name.js";

function app(prefix: string) {
  const hono = new Hono();
  hono.use(
    "*",
    createOidcPromptCookieNameMiddleware(() => prefix),
  );
  hono.get("/seen", (c) => {
    c.header("set-cookie", "oidc_login_prompt=signed; Path=/; HttpOnly", { append: true });
    c.header("set-cookie", "oidc_consent_prompt=code; Path=/", { append: true });
    c.header("set-cookie", "better-auth.session_token=x; Path=/", { append: true });
    return c.json({ cookie: c.req.header("cookie") ?? null });
  });
  return hono;
}

describe("OIDC prompt cookie names", () => {
  it("does nothing without a prefix", async () => {
    const res = await app("").request("/seen", { headers: { cookie: "oidc_login_prompt=a; x=1" } });
    expect(await res.json()).toEqual({ cookie: "oidc_login_prompt=a; x=1" });
    expect(res.headers.getSetCookie()).toEqual([
      "oidc_login_prompt=signed; Path=/; HttpOnly",
      "oidc_consent_prompt=code; Path=/",
      "better-auth.session_token=x; Path=/",
    ]);
  });

  it("prefixes what Better Auth sets and hides the prefix from it", async () => {
    const res = await app("lax-test-").request("/seen", {
      headers: { cookie: "lax-test-oidc_login_prompt=mine; oidc_login_prompt=live; x=1" },
    });
    expect(await res.json()).toEqual({ cookie: "oidc_login_prompt=mine; x=1" });
    expect(res.headers.getSetCookie()).toEqual([
      "lax-test-oidc_login_prompt=signed; Path=/; HttpOnly",
      "lax-test-oidc_consent_prompt=code; Path=/",
      "better-auth.session_token=x; Path=/",
    ]);
  });
});
