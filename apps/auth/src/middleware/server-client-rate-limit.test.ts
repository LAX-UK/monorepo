import { AUTH_RATE_LIMIT_POLICY } from "@auction/auth";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { createAuthIssuerRateLimitMiddleware } from "./auth-rate-limit.js";
import { createInProcessSlidingWindowStore } from "./resilient-sliding-window-store.js";

const RL = AUTH_RATE_LIMIT_POLICY;
const SECRET = "bff-secret";

function buildApp() {
  const authenticate = vi.fn(async (clientId: string, secret: string) =>
    clientId === "lax-web" && secret === SECRET ? "lax-web" : null,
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

function post(app: Hono, path: string, fields: Record<string, string>, secret = SECRET) {
  return app.request(path, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`lax-web:${secret}`).toString("base64")}`,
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
