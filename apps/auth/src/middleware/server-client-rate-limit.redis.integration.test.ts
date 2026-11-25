import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AUTH_RATE_LIMIT_POLICY } from "@auction/auth";
import { Hono } from "hono";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuthIssuerRateLimitMiddleware } from "./auth-rate-limit.js";

/** The issuer's server-to-server limits against a real redis-server on a free port; skipped when there is none. */
const RL = AUTH_RATE_LIMIT_POLICY;
const SECRET = "bff-secret";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let server: ChildProcess | undefined;
let redis: Redis | undefined;
let dir: string | undefined;
let available = false;

/**
 * CI provides a Redis service (`REDIS_URL`), and there the limits must be proven against it: a
 * suite that skipped silently would pass without checking anything. Elsewhere the test starts a
 * `redis-server` of its own on a free port, and skips when the machine has none. The shared
 * service is only used in CI, because every test starts by emptying the database.
 */
const ciRedisUrl = process.env.CI ? process.env.REDIS_URL : undefined;

async function connectWhenReady(client: Redis): Promise<boolean> {
  for (let i = 0; i < 40; i += 1) {
    try {
      await client.connect();
      await client.ping();
      return true;
    } catch {
      await sleep(100);
    }
  }
  return false;
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "server-client-rl-"));
  try {
    if (ciRedisUrl) {
      const client = new Redis(ciRedisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
      client.on("error", () => undefined);
      available = await connectWhenReady(client);
      if (available) redis = client;
      else client.disconnect();
      return;
    }
    const port = await freePort();
    server = spawn(
      "redis-server",
      ["--port", String(port), "--bind", "127.0.0.1", "--save", "", "--dir", dir],
      { stdio: "ignore" },
    );
    server.on("error", () => {
      server = undefined;
    });
    const client = new Redis({
      host: "127.0.0.1",
      port,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
    });
    client.on("error", () => undefined);
    available = server ? await connectWhenReady(client) : false;
    if (available) redis = client;
    else client.disconnect();
  } catch {
    available = false;
  }
}, 15_000);

afterAll(async () => {
  redis?.disconnect();
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function buildApp(store: Redis) {
  const app = new Hono();
  app.use(
    "/api/auth/*",
    // Every request comes from one address, as when a web server calls the issuer for its visitors.
    createAuthIssuerRateLimitMiddleware(store, () => "10.0.0.5", {
      authenticateServerClient: async (clientId, secret) =>
        (clientId === "lax-web" || clientId === "lax-account-web") && secret === SECRET
          ? clientId
          : null,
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

function call(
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

const live = (fn: (store: Redis) => Promise<void>) => async (ctx: { skip: () => void }) => {
  if (!available || !redis) {
    if (ciRedisUrl) throw new Error("CI's Redis service is not reachable at REDIS_URL");
    return ctx.skip();
  }
  await redis.flushall();
  await fn(redis);
};

describe("server-to-server issuer limits against a real Redis", () => {
  it(
    "lets many visitors sign in and refresh through one web server without exhausting the budget",
    live(async (store) => {
      const app = buildApp(store);
      const visitors = RL.authGeneralMax * 4;
      for (let visitor = 0; visitor < visitors; visitor += 1) {
        const exchange = await call(app, "/api/auth/oauth2/token", {
          grant_type: "authorization_code",
          code: `code-${visitor}`,
        });
        const refresh = await call(app, "/api/auth/oauth2/token", {
          grant_type: "refresh_token",
          refresh_token: `refresh-${visitor}`,
        });
        const account = await call(app, "/api/auth/lax/account-security-facts", {
          token: `access-${visitor}`,
        });
        expect([exchange.status, refresh.status, account.status]).toEqual([200, 200, 200]);
      }
      expect(await store.exists("rl:auth-issuer:10.0.0.5")).toBe(0);
      expect(await store.exists("rl:auth-issuer:account-routes:10.0.0.5")).toBe(0);
    }),
  );

  it(
    "still limits one abusive client replaying a single grant",
    live(async (store) => {
      const app = buildApp(store);
      const statuses: number[] = [];
      for (let n = 0; n <= RL.serverClientGrantMax + 5; n += 1) {
        statuses.push(
          (
            await call(app, "/api/auth/oauth2/token", {
              grant_type: "refresh_token",
              refresh_token: "one-stolen-token",
            })
          ).status,
        );
      }
      expect(statuses.filter((status) => status === 200)).toHaveLength(RL.serverClientGrantMax);
      expect(statuses.at(-1)).toBe(429);
      // Another visitor on the same server is unaffected.
      const other = await call(app, "/api/auth/oauth2/token", {
        grant_type: "refresh_token",
        refresh_token: "someone-else",
      });
      expect(other.status).toBe(200);
    }),
  );

  it(
    "keeps limiting client-secret guessing per address",
    live(async (store) => {
      const app = buildApp(store);
      const statuses: number[] = [];
      for (let n = 0; n < RL.authGeneralMax + 10; n += 1) {
        statuses.push(
          (
            await call(
              app,
              "/api/auth/oauth2/token",
              { grant_type: "authorization_code", code: `c-${n}` },
              `guess-${n}`,
            )
          ).status,
        );
      }
      expect(statuses.filter((status) => status === 429).length).toBeGreaterThanOrEqual(10);
    }),
  );

  it(
    "does not refuse a client with a correct secret because another client on the address sent a wrong one (R3-P2-1)",
    live(async (store) => {
      const app = buildApp(store);
      for (let n = 0; n <= RL.authGeneralMax + 5; n += 1) {
        await call(
          app,
          "/api/auth/oauth2/token",
          { grant_type: "authorization_code", code: `rotated-${n}` },
          "old-secret",
          "lax-account-web",
        );
      }
      const wrong = await call(
        app,
        "/api/auth/oauth2/token",
        { grant_type: "authorization_code", code: "again" },
        "old-secret",
        "lax-account-web",
      );
      expect(wrong.status).toBe(429);
      const bid = await call(app, "/api/auth/oauth2/token", {
        grant_type: "authorization_code",
        code: "a-visitor",
      });
      expect(bid.status).toBe(200);
    }),
  );

  it(
    "does not let one visitor's rejected codes lock out another person's refresh (review F1)",
    live(async (store) => {
      const app = buildApp(store);
      for (let n = 0; n < RL.serverClientMax + 20; n += 1) {
        const response = await call(app, "/api/auth/oauth2/token", {
          grant_type: "authorization_code",
          code: `bogus-${n}`,
        });
        expect(response.status).toBe(400);
      }
      expect(await store.zcard("rl:auth-issuer:server-client:lax-web")).toBe(0);
      const other = await call(app, "/api/auth/oauth2/token", {
        grant_type: "refresh_token",
        refresh_token: "someone-else",
      });
      expect(other.status).toBe(200);
    }),
    60_000,
  );

  it(
    "budgets data-export and passkey calls per client, and keeps a full general bucket from blocking token calls (review F2)",
    live(async (store) => {
      const app = buildApp(store);
      const paths = [
        "/api/auth/lax/data-exports/current",
        "/api/auth/lax/account-sign-in-methods/passkeys/rename",
      ];
      for (const path of paths) {
        for (let n = 0; n < RL.authGeneralMax + 5; n += 1) {
          expect((await call(app, path, { token: `s-${path}-${n}` })).status).toBe(200);
        }
      }
      expect(await store.exists("rl:auth-issuer:10.0.0.5")).toBe(0);
      for (let n = 0; n < RL.authGeneralMax + 5; n += 1) {
        await app.request("/api/auth/anything", { method: "POST" });
      }
      const refresh = await call(app, "/api/auth/oauth2/token", {
        grant_type: "refresh_token",
        refresh_token: "account-user",
      });
      expect(refresh.status).toBe(200);
    }),
  );

  it(
    "keys a phone verification on the session, not on the typed code (review F3)",
    live(async (store) => {
      const app = buildApp(store);
      let last = 200;
      for (let n = 0; n <= RL.serverClientGrantMax; n += 1) {
        last = (
          await call(app, "/api/auth/lax/account-phone/verify", {
            token: "one-session",
            code: `${100000 + n}`,
          })
        ).status;
      }
      expect(last).toBe(429);
    }),
  );
});
