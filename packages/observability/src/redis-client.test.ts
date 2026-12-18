import { describe, expect, it, vi } from "vitest";

const ctor = vi.hoisted(() => vi.fn());

vi.mock("ioredis", () => ({
  Redis: class {
    args: unknown[];
    constructor(...args: unknown[]) {
      ctor(...args);
      this.args = args;
    }
  },
}));

import { REDIS_KEEP_ALIVE_MS, createRedisClient, withRedisKeepAlive } from "./redis-client.js";

describe("withRedisKeepAlive", () => {
  it("adds keepAlive 30s and noDelay", () => {
    expect(withRedisKeepAlive()).toEqual({ keepAlive: 30_000, noDelay: true });
    expect(REDIS_KEEP_ALIVE_MS).toBeLessThan(120_000);
  });

  it("preserves caller options", () => {
    const out = withRedisKeepAlive({
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableReadyCheck: true,
    });
    expect(out).toMatchObject({
      keepAlive: 30_000,
      noDelay: true,
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableReadyCheck: true,
    });
  });

  it("lets a caller override a keepalive default", () => {
    expect(withRedisKeepAlive({ keepAlive: 10_000 }).keepAlive).toBe(10_000);
  });
});

describe("createRedisClient", () => {
  it("passes url and merged options", () => {
    ctor.mockClear();
    const retryStrategy = (n: number) => n;
    createRedisClient("redis://h:6379", { maxRetriesPerRequest: 1, retryStrategy });
    expect(ctor).toHaveBeenCalledWith("redis://h:6379", {
      keepAlive: 30_000,
      noDelay: true,
      maxRetriesPerRequest: 1,
      retryStrategy,
    });
  });

  it("works with a url only", () => {
    ctor.mockClear();
    createRedisClient("redis://h:6379");
    expect(ctor).toHaveBeenCalledWith("redis://h:6379", { keepAlive: 30_000, noDelay: true });
  });

  it("works with an options object", () => {
    ctor.mockClear();
    createRedisClient({ host: "h", port: 1, lazyConnect: true });
    expect(ctor).toHaveBeenCalledWith({
      keepAlive: 30_000,
      noDelay: true,
      host: "h",
      port: 1,
      lazyConnect: true,
    });
  });
});
