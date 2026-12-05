import { describe, expect, it, vi } from "vitest";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";
import { RateLimitedAtgPollThrottle } from "./rate-limited-atg-poll-throttle.js";

describe("RateLimitedAtgPollThrottle", () => {
  it("allows one check per sale per cooldown", async () => {
    const increment = vi
      .fn()
      .mockResolvedValueOnce({ allowed: true, remaining: 0 })
      .mockResolvedValueOnce({ allowed: false, remaining: 0, retryAfterSec: 20 });
    const throttle = new RateLimitedAtgPollThrottle({ increment } as IRateLimitStore);

    expect(await throttle.tryAcquire("sale-1")).toBe(true);
    expect(await throttle.tryAcquire("sale-1")).toBe(false);
    expect(increment).toHaveBeenCalledWith("rl:atg-poll:sale-1", 1, 30);
  });

  it("gives the allowance back through the store", async () => {
    const reset = vi.fn().mockResolvedValue(undefined);
    const throttle = new RateLimitedAtgPollThrottle({
      increment: vi.fn(),
      reset,
    } as IRateLimitStore);
    await throttle.release("sale-1");
    expect(reset).toHaveBeenCalledWith("rl:atg-poll:sale-1");
  });
});
