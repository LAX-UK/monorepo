import { describe, expect, it } from "vitest";
import { IdentityRejectedError, IdentityUnavailableError } from "./errors.js";
import {
  VISITOR_SIGN_IN_LIMITS,
  type VisitorLimitStore,
  admitVisitorSignInStart,
  mayExchangeCode,
  recordFailedCodeExchange,
  visitorBudgetAddress,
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

  it("counts login_required, the recent-authentication refusal, like invalid_grant", async () => {
    const store = memoryStore();
    const cause = new IdentityRejectedError(400, "stale", "login_required");
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.failedExchangeMax; n += 1) {
      await recordFailedCodeExchange(store, "bid", "203.0.113.7", cause);
    }
    expect(await mayExchangeCode(store, "bid", "203.0.113.7")).toBe(false);
  });

  it("does not charge visitors for the server's own client-authentication failures", async () => {
    const store = memoryStore();
    const causes = [
      new IdentityRejectedError(401, "bad secret", "invalid_client"),
      new IdentityRejectedError(400, "not allowed", "unauthorized_client"),
      new IdentityRejectedError(403, "forbidden"),
    ];
    for (const cause of causes) {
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

  it("gives every address in one IPv6 /64 a single budget, and other /64s their own", async () => {
    const store = memoryStore();
    for (let n = 0; n < VISITOR_SIGN_IN_LIMITS.startMax; n += 1) {
      await admitVisitorSignInStart(store, "bid", `2001:db8:1:2:${n.toString(16)}::${n + 1}`);
    }
    expect(
      (await admitVisitorSignInStart(store, "bid", "2001:db8:1:2:ffff:ffff:ffff:ffff")).allowed,
    ).toBe(false);
    expect((await admitVisitorSignInStart(store, "bid", "2001:db8:1:3::1")).allowed).toBe(true);
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:0db8:0001:0002::/64"],
    ["2001:DB8:1:2::9", "2001:0db8:0001:0002::/64"],
    ["2001:db8::1", "2001:0db8:0000:0000::/64"],
    ["::1", "0000:0000:0000:0000::/64"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["fe80::1%eth0", "fe80:0000:0000:0000::/64"],
    ["not-an-address:", "not-an-address:"],
  ])("budgets %s as %s", (address, budget) => {
    expect(visitorBudgetAddress(address)).toBe(budget);
  });
});
