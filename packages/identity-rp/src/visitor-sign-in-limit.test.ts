import { describe, expect, it } from "vitest";
import { IdentityRejectedError, IdentityUnavailableError } from "./errors.js";
import {
  VISITOR_SIGN_IN_LIMITS,
  type VisitorLimitStore,
  admitVisitorSignInStart,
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
    async admit(key, _windowSec, max) {
      const used = counts.get(key) ?? 0;
      if (used >= max) return { admitted: false, retryAfterSec: 42 };
      counts.set(key, used + 1);
      return { admitted: true };
    },
  };
}

const refused = new IdentityRejectedError(400, "invalid_grant", "invalid_grant");

describe("visitor sign-in limits", () => {
  it("refuses a visitor that starts too many sign-ins, and only that visitor", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      expect(await admitVisitorSignInStart(store, "bid", "203.0.113.7")).toEqual({
        allowed: true,
      });
    }
    expect(await admitVisitorSignInStart(store, "bid", "203.0.113.7")).toEqual({
      allowed: false,
      retryAfterSec: 42,
    });
    expect(await admitVisitorSignInStart(store, "bid", "203.0.113.8")).toEqual({ allowed: true });
  });

  it("budgets silent probes apart from the starts a visitor presses", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      await admitVisitorSignInStart(store, "bid", "203.0.113.7", "silent");
    }
    expect((await admitVisitorSignInStart(store, "bid", "203.0.113.7", "silent")).allowed).toBe(
      false,
    );
    expect(await admitVisitorSignInStart(store, "bid", "203.0.113.7")).toEqual({ allowed: true });
  });

  it("stops exchanging codes for a visitor whose exchanges keep failing", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(true);
      await recordFailedCodeExchange(store, "bid", "203.0.113.7", refused);
    }
    expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(false);
    expect(await mayExchangeCode(store, "bid", "203.0.113.8")).toBe(true);
  });

  it("does not count an exchange that failed because the provider was unavailable", async () => {
    const store = memoryStore();
    for (const cause of [new IdentityUnavailableError("timeout"), new Error("network down")]) {
      for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
        await recordFailedCodeExchange(store, "bid", "203.0.113.7", cause);
      }
    }
    expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(true);
  });

  it("does not budget a visitor whose address is unknown", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax + 5; n += 1) {
      expect(await admitVisitorSignInStart(store, "bid", "unknown")).toEqual({ allowed: true });
    }
  });
});
