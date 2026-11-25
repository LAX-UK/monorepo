import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  VISITOR_SIGN_IN_LIMITS,
  allowVisitorSignInStart,
  createRedisVisitorLimitStore,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "@auction/identity-rp";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** The per-visitor sign-in counters against a real redis-server on a free port. */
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

let server: ChildProcess | undefined;
let redis: Redis | undefined;
let dir: string | undefined;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "visitor-limit-"));
  const port = await freePort();
  server = spawn(
    "redis-server",
    ["--port", String(port), "--bind", "127.0.0.1", "--save", "", "--dir", dir],
    { stdio: "ignore" },
  );
  const client = new Redis({
    host: "127.0.0.1",
    port,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    retryStrategy: () => null,
  });
  client.on("error", () => undefined);
  for (let i = 0; i < 50 && !redis; i += 1) {
    try {
      await client.connect();
      await client.ping();
      redis = client;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  if (!redis) throw new Error("redis-server did not start");
}, 15_000);

afterAll(() => {
  redis?.disconnect();
  server?.kill();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("per-visitor sign-in limits against a real Redis", () => {
  it("refuses one visitor's sign-in starts past the limit and no other visitor's", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      expect(await allowVisitorSignInStart(store, "t1", "203.0.113.20")).toBe(true);
    }
    expect(await allowVisitorSignInStart(store, "t1", "203.0.113.20")).toBe(false);
    expect(await allowVisitorSignInStart(store, "t1", "203.0.113.21")).toBe(true);
  });

  it("stops code exchanges only for the visitor whose exchanges failed", async () => {
    const store = createRedisVisitorLimitStore(redis as Redis);
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      expect(await mayExchangeCode(store, "t2", "203.0.113.30")).toBe(true);
      await recordFailedCodeExchange(store, "t2", "203.0.113.30");
    }
    expect(await mayExchangeCode(store, "t2", "203.0.113.30")).toBe(false);
    expect(await mayExchangeCode(store, "t2", "203.0.113.31")).toBe(true);
    expect(await (redis as Redis).ttl("rl:t2:signin-failed:203.0.113.30")).toBeGreaterThan(0);
  });
});
