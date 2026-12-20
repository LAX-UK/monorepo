import type { Redis } from "ioredis";
import { describe, expect, it, vi } from "vitest";
import { RedisLuaRateLimitStore } from "./redis-lua-rate-limit.store.js";

describe("RedisLuaRateLimitStore.decrement", () => {
  it("takes one use off the key with a script, and does not delete the key", async () => {
    const evalFn = vi.fn().mockResolvedValue(1);
    const del = vi.fn();
    const store = new RedisLuaRateLimitStore({ eval: evalFn, del } as unknown as Redis);
    await store.decrement("rl:enquiry-reply:person:u1");
    expect(evalFn).toHaveBeenCalledTimes(1);
    const [script, keys, key] = evalFn.mock.calls[0] as [string, number, string];
    expect(keys).toBe(1);
    expect(key).toBe("rl:enquiry-reply:person:u1");
    expect(script).toContain("DECR");
    expect(del).not.toHaveBeenCalled();
  });

  it("never goes below zero: an unused or last use removes the key instead of making it negative", async () => {
    const evalFn = vi.fn().mockResolvedValue(0);
    const store = new RedisLuaRateLimitStore({ eval: evalFn } as unknown as Redis);
    await store.decrement("k");
    const [script] = evalFn.mock.calls[0] as [string];
    expect(script).toContain("current == nil");
    expect(script).toContain("current <= 1");
  });
});
