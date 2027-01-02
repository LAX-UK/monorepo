import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createEndedSessionCookieMiddleware } from "./ended-session-cookies.js";

const COOKIE =
  "theme=dark; __Secure-better-auth.session_token=token.sig; __Secure-better-auth.session_data=cached";

function appWith(readSession: (headers: Headers) => Promise<unknown>) {
  const app = new Hono();
  app.use("/authorize", createEndedSessionCookieMiddleware({ readSession }));
  app.get("/authorize", (c) => c.text(c.req.raw.headers.get("cookie") ?? ""));
  return app;
}

describe("createEndedSessionCookieMiddleware", () => {
  it("treats a browser whose sign-in has ended as signed out and removes its cookies", async () => {
    const app = appWith(async () => null);

    const res = await app.request("/authorize", { headers: { cookie: COOKIE } });

    expect(await res.text()).toBe("theme=dark");
    expect(res.headers.getSetCookie()).toEqual([
      "__Secure-better-auth.session_token=; Max-Age=0; Path=/; Secure",
      "__Secure-better-auth.session_data=; Max-Age=0; Path=/; Secure",
    ]);
  });

  it.each([
    ["the sign-in is live", async () => ({ id: "session" })],
    [
      "the record cannot be read",
      async () => {
        throw new Error("db down");
      },
    ],
  ])("changes nothing when %s", async (_name, readSession) => {
    const app = appWith(readSession);

    const res = await app.request("/authorize", { headers: { cookie: COOKIE } });

    expect(await res.text()).toBe(COOKIE);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("does not read the record when the request carries no cookie cache", async () => {
    const readSession = vi.fn(async () => null);
    const app = appWith(readSession);

    await app.request("/authorize", {
      headers: { cookie: "better-auth.session_token=token.sig" },
    });

    expect(readSession).not.toHaveBeenCalled();
  });
});
