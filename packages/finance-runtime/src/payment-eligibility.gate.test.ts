import { describe, expect, it, vi } from "vitest";
import {
  PaymentEligibilityGate,
  createPaymentEligibilityGate,
  paymentsAreLive,
} from "./payment-eligibility.gate.js";

const personal = {
  findById: vi.fn(async () => ({ id: "le-1", kind: "individual", status: "approved" }) as never),
};
const input = { payerUserId: "user-1", buyerLegalEntityId: "le-1" };

describe("paymentsAreLive", () => {
  it.each([
    [{ NODE_ENV: "production" }, true],
    [{ NODE_ENV: "development", APP_ENV: "production" }, true],
    [{ NODE_ENV: "test", STRIPE_SECRET_KEY: "sk_live_fixture" }, true],
    [{ NODE_ENV: "development", STRIPE_SECRET_KEY: " sk_live_fixture " }, true],
    [
      { NODE_ENV: "development", APP_ENV: "development", STRIPE_SECRET_KEY: "sk_test_fixture" },
      false,
    ],
    [{ NODE_ENV: "test", APP_ENV: "test" }, false],
    [{}, false],
  ])("%j -> %s", (env, live) => {
    expect(paymentsAreLive(env)).toBe(live);
  });
});

describe("createPaymentEligibilityGate", () => {
  it.each([
    [
      "a production deployment whose NODE_ENV is not production",
      { NODE_ENV: "development", APP_ENV: "production" },
    ],
    [
      "a live Stripe key",
      { NODE_ENV: "test", APP_ENV: "test", STRIPE_SECRET_KEY: "sk_live_fixture" },
    ],
    ["a production build", { NODE_ENV: "production" }],
  ])(
    "holds an unverified personal payer when no identity provider is set, with %s",
    async (_label, env) => {
      const gate = createPaymentEligibilityGate({ accounts: personal, identity: null, env });
      await expect(gate.check(input)).resolves.toEqual({
        kind: "held",
        reason: "identity_verification_required",
      });
    },
  );

  it("does not ask for identity where no payments are taken and nobody can verify", async () => {
    const gate = createPaymentEligibilityGate({
      accounts: personal,
      identity: null,
      env: {
        NODE_ENV: "development",
        APP_ENV: "development",
        STRIPE_SECRET_KEY: "sk_test_fixture",
      },
    });
    await expect(gate.check(input)).resolves.toEqual({ kind: "payable" });
  });

  it("still asks the identity provider when one is set, whatever the deployment", async () => {
    const identity = {
      findBidActorEligibility: vi.fn(async () => ({
        emailVerified: true,
        kycStatus: "approved" as const,
      })),
    };
    const gate = createPaymentEligibilityGate({
      accounts: personal,
      identity,
      env: { APP_ENV: "production" },
    });
    await expect(gate.check(input)).resolves.toEqual({ kind: "payable" });
    expect(identity.findBidActorEligibility).toHaveBeenCalledWith("user-1");
  });
});

describe("PaymentEligibilityGate.captureBlock", () => {
  const live = { NODE_ENV: "test", APP_ENV: "test" };
  const gateWith = (holds: Record<string, "none" | "hold" | "blocked">) =>
    createPaymentEligibilityGate({
      accounts: personal,
      identity: null,
      env: live,
      amlHolds: {
        getHold: vi.fn(async (userId: string) =>
          holds[userId] ? { status: holds[userId], reason: null } : null,
        ),
      },
    });

  it("lets money through for a payer with no hold", async () => {
    await expect(gateWith({ "user-1": "none" }).captureBlock(input)).resolves.toBeNull();
  });

  it.each(["hold", "blocked"] as const)("blocks money for a payer on an AML %s", async (status) => {
    await expect(gateWith({ "user-1": status }).captureBlock(input)).resolves.toEqual({
      kind: "held",
      reason: "aml_hold",
    });
  });

  it("blocks money when the lot's winner, not the payer, is on hold", async () => {
    await expect(
      gateWith({ "winner-1": "blocked" }).captureBlock({ ...input, alsoUserIds: ["winner-1"] }),
    ).resolves.toEqual({ kind: "held", reason: "aml_hold" });
  });

  it("fails closed when the gate has no hold store", async () => {
    const gate = new PaymentEligibilityGate(personal, null);
    await expect(gate.captureBlock(input)).rejects.toThrow(
      "payment_capture_gate_aml_holds_missing",
    );
    await expect(gate.check(input)).resolves.toEqual({ kind: "payable" });
  });

  it("keeps the account rule first, and never shows an AML hold through check()", async () => {
    const gate = gateWith({ "user-1": "hold" });
    await expect(gate.check(input)).resolves.toEqual({ kind: "payable" });
    const closed = createPaymentEligibilityGate({
      accounts: {
        findById: vi.fn(
          async () => ({ id: "le", kind: "organisation", status: "rejected" }) as never,
        ),
      },
      identity: null,
      env: live,
      amlHolds: { getHold: async () => ({ status: "hold", reason: null }) },
    });
    await expect(closed.captureBlock(input)).resolves.toEqual({
      kind: "refused",
      reason: "organisation_closed",
    });
  });
});
