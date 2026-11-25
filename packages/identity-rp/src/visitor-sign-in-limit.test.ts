import { describe, expect, it } from "vitest";
import {
  VISITOR_SIGN_IN_LIMITS,
  type VisitorLimitStore,
  allowVisitorSignInStart,
  mayExchangeCode,
  recordFailedCodeExchange,
} from "./visitor-sign-in-limit.js";

function memoryStore(): VisitorLimitStore {
  const counts = new Map<string, number>();
  return {
    async record(key) {
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return next;
    },
    async count(key) {
      return counts.get(key) ?? 0;
    },
  };
}

describe("visitor sign-in limits", () => {
  it("refuses a visitor that starts too many sign-ins, and only that visitor", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      expect(await allowVisitorSignInStart(store, "bid", "203.0.113.7")).toBe(true);
    }
    expect(await allowVisitorSignInStart(store, "bid", "203.0.113.7")).toBe(false);
    expect(await allowVisitorSignInStart(store, "bid", "203.0.113.8")).toBe(true);
  });

  it("stops exchanging codes for a visitor whose exchanges keep failing", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(true);
      await recordFailedCodeExchange(store, "bid", "203.0.113.7");
    }
    expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(false);
    expect(await mayExchangeCode(store, "bid", "203.0.113.8")).toBe(true);
  });

  it("does not budget a visitor whose address is unknown", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax + 5; n += 1) {
      expect(await allowVisitorSignInStart(store, "bid", "unknown")).toBe(true);
    }
  });
});
