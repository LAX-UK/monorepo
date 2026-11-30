import { AUTH_RATE_LIMIT_POLICY } from "@auction/auth";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createAuthIssuerRateLimitMiddleware } from "./auth-rate-limit.js";
import { createInProcessSlidingWindowStore } from "./resilient-sliding-window-store.js";

const RL = AUTH_RATE_LIMIT_POLICY;
const SECRET = "bff-secret";

function buildApp() {
  const authenticate = vi.fn(async (clientId: string, secret: string) =>
    (clientId === "lax-web" || clientId === "lax-account-web") && secret === SECRET
      ? clientId
      : null,
  );
  const app = new Hono();
  app.use(
    "/api/auth/*",
    createAuthIssuerRateLimitMiddleware(createInProcessSlidingWindowStore(), () => "10.0.0.5", {
      authenticateServerClient: authenticate,
    }),
  );
  app.post("/api/auth/*", (c) => c.json({ ok: true }));
  return { app, authenticate };
}

function post(
  app: Hono,
  path: string,
  fields: Record<string, string>,
  secret = SECRET,
  clientId = "lax-web",
) {
  return app.request(path, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`,
    },
    body: new URLSearchParams(fields),
  });
}

describe("token endpoint budgets (N-P0-1)", () => {
  it("does not count one web server's many visitors against a shared address budget", async () => {
    const { app } = buildApp();
    for (let user = 0; user < RL.authGeneralMax * 3; user += 1) {
      const response = await post(app, "/api/auth/oauth2/token", {
        grant_type: "refresh_token",
        refresh_token: `refresh-${user}`,
      });
      expect(response.status).toBe(200);
    }
  });

  it("still limits one grant that is replayed too often", async () => {
    const { app } = buildApp();
    const statuses: number[] = [];
    for (let n = 0; n <= RL.serverClientGrantMax; n += 1) {
      statuses.push(
        (
          await post(app, "/api/auth/oauth2/token", {
            grant_type: "refresh_token",
            refresh_token: "same-token",
          })
        ).status,
      );
    }
    expect(statuses.slice(0, -1).every((status) => status === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it("keeps the per-address budget for calls that fail client authentication", async () => {
    const { app } = buildApp();
    const statuses: number[] = [];
    for (let n = 0; n <= RL.authGeneralMax + 5; n += 1) {
      statuses.push(
        (
          await post(
            app,
            "/api/auth/oauth2/token",
            { grant_type: "authorization_code", code: `guess-${n}` },
            `wrong-${n}`,
          )
        ).status,
      );
    }
    expect(statuses.filter((status) => status === 200)).toHaveLength(RL.authGeneralMax);
    expect(statuses.at(-1)).toBe(429);
  });

  it("refuses an over-budget address before looking up any secret", async () => {
    const { app, authenticate } = buildApp();
    for (let n = 0; n <= RL.authGeneralMax; n += 1) {
      await post(app, "/api/auth/oauth2/token", { grant_type: "refresh_token" }, `wrong-${n}`);
    }
    authenticate.mockClear();
    const response = await post(app, "/api/auth/oauth2/token", { grant_type: "refresh_token" });
    expect(response.status).toBe(429);
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("does not refuse other clients on the address because one client sent a wrong secret (R3-P2-1)", async () => {
    const { app } = buildApp();
    const statuses: number[] = [];
    for (let n = 0; n <= RL.authGeneralMax + 5; n += 1) {
      statuses.push(
        (
          await post(
            app,
            "/api/auth/oauth2/token",
            { grant_type: "authorization_code", code: `rotated-${n}` },
            "old-secret",
            "lax-account-web",
          )
        ).status,
      );
    }
    expect(statuses.at(-1)).toBe(429);
    const bid = await post(app, "/api/auth/oauth2/token", {
      grant_type: "authorization_code",
      code: "a-visitor",
    });
    expect(bid.status).toBe(200);
  });

  it("still bounds guessing across many made-up client ids from one address", async () => {
    const { app } = buildApp();
    const statuses: number[] = [];
    const ceiling = RL.authGeneralMax * RL.serverAuthFailureAddressFactor;
    for (let n = 0; n <= ceiling + 5; n += 1) {
      statuses.push(
        (
          await post(
            app,
            "/api/auth/oauth2/token",
            { grant_type: "authorization_code", code: `c-${n}` },
            "guess",
            `made-up-${n}`,
          )
        ).status,
      );
    }
    expect(statuses.at(-1)).toBe(429);
  });

  it("counts a request with no client credentials per address without a lookup", async () => {
    const { app, authenticate } = buildApp();
    const response = await app.request("/api/auth/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: "c" }),
    });
    expect(response.status).toBe(200);
    expect(authenticate).not.toHaveBeenCalled();
  });
});

describe("LAX Account route budgets (N-P1-2)", () => {
  it("does not let every person's page views share one ceiling", async () => {
    const { app } = buildApp();
    for (let view = 0; view < RL.accountRouteMax + 50; view += 1) {
      const response = await post(app, "/api/auth/lax/account-security-facts", {
        token: `access-token-${view % 400}`,
      });
      expect(response.status).toBe(200);
    }
  });

  it("limits one session's access token that is reloaded too often", async () => {
    const { app } = buildApp();
    let last = 200;
    for (let n = 0; n <= RL.serverClientGrantMax; n += 1) {
      last = (await post(app, "/api/auth/lax/account-security-facts", { token: "one" })).status;
    }
    expect(last).toBe(429);
  });

  it("keeps the per-address ceiling for failed client authentication", async () => {
    const { app } = buildApp();
    let rejected = 0;
    for (let n = 0; n <= RL.accountRouteMax + 2; n += 1) {
      const response = await post(
        app,
        "/api/auth/lax/account-security-facts",
        { token: "t" },
        `wrong-${n}`,
      );
      if (response.status === 429) rejected += 1;
    }
    expect(rejected).toBeGreaterThan(0);
  });
});

function buildAppRejectingBogusCodes() {
  const app = new Hono();
  app.use(
    "/api/auth/*",
    createAuthIssuerRateLimitMiddleware(createInProcessSlidingWindowStore(), () => "10.0.0.5", {
      authenticateServerClient: async (clientId, secret) =>
        clientId === "lax-web" && secret === SECRET ? "lax-web" : null,
    }),
  );
  app.post("/api/auth/*", async (c) => {
    const body = new URLSearchParams(await c.req.text());
    return (body.get("code") ?? "").startsWith("bogus")
      ? c.json({ error: "invalid_grant" }, 400)
      : c.json({ ok: true });
  });
  return app;
}

describe("one visitor's rejected grants (review F1)", () => {
  it("does not let made-up codes use up the budget every other person shares", async () => {
    const app = buildAppRejectingBogusCodes();
    for (let n = 0; n < RL.serverClientMax + 20; n += 1) {
      const response = await post(app, "/api/auth/oauth2/token", {
        grant_type: "authorization_code",
        code: `bogus-${n}`,
      });
      expect(response.status).toBe(400);
    }
    const otherUser = await post(app, "/api/auth/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: "someone-else",
    });
    expect(otherUser.status).toBe(200);
  });

  it("still stops a client that succeeds more often than the per-client ceiling", async () => {
    const app = buildAppRejectingBogusCodes();
    let refused = 0;
    for (let n = 0; n < RL.serverClientMax + 10; n += 1) {
      const response = await post(app, "/api/auth/oauth2/token", {
        grant_type: "refresh_token",
        refresh_token: `user-${n}`,
      });
      if (response.status === 429) refused += 1;
    }
    expect(refused).toBe(10);
  });
});

describe("every Account server route is budgeted per client (review F2)", () => {
  const paths = [
    "/api/auth/lax/data-exports",
    "/api/auth/lax/data-exports/current",
    "/api/auth/lax/data-exports/download",
    "/api/auth/lax/data-exports/delete",
    "/api/auth/lax/account-sign-in-methods/passkeys/rename",
    "/api/auth/lax/account-sign-in-methods/passkeys/remove",
  ];

  it.each(paths)("%s does not share the per-address bucket", async (path) => {
    const { app } = buildApp();
    for (let n = 0; n < RL.authGeneralMax + 20; n += 1) {
      const response = await post(app, path, { token: `session-${n}` });
      expect(response.status).toBe(200);
    }
  });

  it("recognises every account path constant the contracts export", async () => {
    const contracts = (await import("@auction/identity-contracts")) as Record<string, unknown>;
    const { isServerCall } = await import("./server-client-caller.js");
    const accountPaths = Object.entries(contracts).filter(
      (entry): entry is [string, string] =>
        entry[0].endsWith("_PATH") &&
        typeof entry[1] === "string" &&
        (entry[1].startsWith("/lax/account-") || entry[1].startsWith("/lax/data-exports")),
    );
    expect(accountPaths.length).toBeGreaterThan(20);
    for (const [name, value] of accountPaths) {
      expect(isServerCall("POST", `/api/auth${value}`), name).toBe(true);
    }
  });

  it("lets an authenticated token call through while the general address bucket is full", async () => {
    const { app } = buildApp();
    // Fill the general per-address bucket with unauthenticated calls to an ordinary route.
    for (let n = 0; n < RL.authGeneralMax + 5; n += 1) {
      await app.request("/api/auth/anything", { method: "POST" });
    }
    const refresh = await post(app, "/api/auth/oauth2/token", {
      grant_type: "refresh_token",
      refresh_token: "account-user",
    });
    expect(refresh.status).toBe(200);
  });
});

describe("Account routes key the grant on the session token (review F3)", () => {
  it("shares one budget between different submitted codes of the same session", async () => {
    const { app } = buildApp();
    let last = 200;
    for (let n = 0; n <= RL.serverClientGrantMax; n += 1) {
      last = (
        await post(app, "/api/auth/lax/account-phone/verify", {
          token: "one-session",
          code: `${100000 + n}`,
        })
      ).status;
    }
    expect(last).toBe(429);
  });

  it("still keys the token endpoint on the authorization code", async () => {
    const { app } = buildApp();
    for (let n = 0; n <= RL.serverClientGrantMax; n += 1) {
      const response = await post(app, "/api/auth/oauth2/token", {
        grant_type: "authorization_code",
        code: `code-${n}`,
      });
      expect(response.status).toBe(200);
    }
  });
});
