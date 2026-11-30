import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/** Runs against the real Redis CI provides (REDIS_URL, see the web-vitest job); skipped when there is none. */
const REDIS_URL = process.env.REDIS_URL;

/**
 * The shared Bid client connects lazily and queues nothing while offline. The guard must connect
 * it before counting; otherwise every sign-in start is refused by the client and goes uncounted
 * (and the refused commands surface as unhandled rejections in the login route).
 */
describe.skipIf(!REDIS_URL)(
  "Bid visitor sign-in guard against the shared lazy Redis client",
  () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);

    beforeAll(() => {
      process.env.REDIS_URL = REDIS_URL ?? "";
      process.env.OIDC_ISSUER_URL = "http://localhost:3003";
      process.env.OIDC_CLIENT_SECRET_LAX_BID_WEB = "test-client-secret-at-least-32-characters";
      process.env.BID_BFF_SESSION_ENCRYPTION_KEY = "08".repeat(32);
      process.on("unhandledRejection", onUnhandled);
    });

    afterAll(async () => {
      process.off("unhandledRejection", onUnhandled);
      const { getBffRedis } = await import("./redis.server");
      getBffRedis().disconnect();
    });

    it("counts a sign-in start in Redis on a client nothing has connected yet", async () => {
      const { bidVisitorSignIn } = await import("./visitor-sign-in-limit.server");
      const { getBffRedis } = await import("./redis.server");
      const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
      const headers = { get: (n: string) => (n.toLowerCase() === "x-forwarded-for" ? ip : null) };
      const key = `rl:bid-bff:signin-start:${ip}`;

      expect(getBffRedis().status).toBe("wait");
      expect(await bidVisitorSignIn.admitStart(headers)).toEqual({ allowed: true });
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(await getBffRedis().zcard(key)).toBe(1);
      await getBffRedis().del(key);
      expect(unhandled).toEqual([]);
    });
  },
);
