import { describe, expect, it } from "vitest";
import { buildSummary, createRedactor, redactKeys, shapeError, summaryFailed } from "./summary.js";

describe("shapeError", () => {
  it("keeps the type, code, message and parameter of a Stripe error", () => {
    expect(
      shapeError({
        type: "StripeInvalidRequestError",
        code: "amount_too_large",
        message: "Amount exceeds the charge.",
        param: "amount",
      }),
    ).toEqual({
      type: "StripeInvalidRequestError",
      code: "amount_too_large",
      message: "Amount exceeds the charge.",
      param: "amount",
    });
  });

  it("falls back for a plain Error and a non-error", () => {
    expect(shapeError(new Error("boom"))).toEqual({
      type: "Error",
      code: null,
      message: "boom",
      param: null,
    });
    expect(shapeError("odd").message).toBe("odd");
  });

  it("redacts a key quoted in a message", () => {
    const quoted = `Invalid API Key provided: ${["sk", "test"].join("_")}_****abcd`;
    const shaped = shapeError({ type: "StripeAuthenticationError", message: quoted });
    expect(shaped.message).toBe("Invalid API Key provided: [redacted]");
  });
});

describe("redactKeys", () => {
  it("redacts live, test and restricted keys", () => {
    const text = ["sk_live_abc", "rk_live_abc", "rk_test_abc", "pk_test_abc"].join(" ");
    expect(redactKeys(text)).toBe("[redacted] [redacted] [redacted] [redacted]");
  });
});

describe("buildSummary", () => {
  const base = {
    runId: "run-1",
    mode: "test" as const,
    stripeApiVersion: "2026-04-22.dahlia",
    startedAt: new Date("2026-12-06T10:00:00.000Z"),
    finishedAt: new Date("2026-12-06T10:00:05.000Z"),
    cleanup: [{ action: "delete connected account", ok: true }],
  };
  const step = (id: string, ok: boolean) => ({
    id,
    scenario: "s",
    kind: "probe" as const,
    control: false,
    description: id,
    request: { amount: 1 },
    ok,
  });

  it("counts accepted and rejected steps and stamps test mode", () => {
    const summary = buildSummary({ ...base, steps: [step("a", true), step("b", false)] });
    expect(summary.mode).toBe("test");
    expect(summary.totals).toEqual({ steps: 2, succeeded: 1, rejected: 1 });
    expect(summary.startedAt).toBe("2026-12-06T10:00:00.000Z");
    expect(summary.fatal).toBeUndefined();
  });

  it("records a fatal error without a key in it", () => {
    const summary = buildSummary({
      ...base,
      steps: [],
      fatal: new Error(`bad ${["sk", "live"].join("_")}_secret`),
    });
    expect(summary.fatal?.message).toBe("bad [redacted]");
    expect(JSON.stringify(summary)).not.toMatch(/sk_(live|test)_/);
  });
});

describe("createRedactor", () => {
  it("hides webhook secrets, bearer tokens and the exact secret value", () => {
    const redact = createRedactor(["plain-secret-value"]);
    expect(redact("a whsec_abc123 b Bearer tok.en/1 c plain-secret-value d")).toBe(
      "a [redacted] b [redacted] c [redacted] d",
    );
  });
});

describe("summaryFailed", () => {
  const ok = { action: "x", ok: true };
  const base = {
    runId: "r",
    mode: "test" as const,
    stripeApiVersion: "v",
    startedAt: new Date(0),
    finishedAt: new Date(0),
    steps: [],
  };
  it("passes a clean run", () => {
    expect(summaryFailed(buildSummary({ ...base, cleanup: [ok] }))).toBe(false);
  });
  it("fails on a fatal error or a failed cleanup step", () => {
    expect(summaryFailed(buildSummary({ ...base, cleanup: [ok], fatal: new Error("x") }))).toBe(
      true,
    );
    expect(summaryFailed(buildSummary({ ...base, cleanup: [{ action: "y", ok: false }] }))).toBe(
      true,
    );
  });
});
