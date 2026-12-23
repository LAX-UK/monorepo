import { describe, expect, it } from "vitest";
import type {
  ChargeRequest,
  MoneyPosition,
  TransferCheckPort,
  TransferRequest,
  TransferView,
} from "./port.js";
import { runCheck } from "./run-check.js";
import { summaryFailed } from "./summary.js";

class FakeStripeError extends Error {
  readonly type = "StripeInvalidRequestError";
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Behaves like a charge-capped transfer: refused above what the charge still holds. */
class FakePort implements TransferCheckPort {
  readonly keys: string[] = [];
  readonly transferRequests: TransferRequest[] = [];
  readonly charges = new Map<string, number>();
  readonly transfers = new Map<string, TransferView>();
  deleted: string[] = [];
  liveMode = false;
  capability = "active";
  failChargeAt: number | null = null;
  failBalanceAfterCalls: number | null = null;
  private balanceCalls = 0;
  private chargeCount = 0;
  private seq = 0;

  async assertTestMode(): Promise<"test"> {
    if (this.liveMode) throw new Error("stripe_transfer_check_refused: live");
    return "test";
  }
  async createConnectedAccount(key: string) {
    this.keys.push(key);
    return { id: "acct_test" };
  }
  async transfersCapability() {
    return this.capability;
  }
  async createCharge(request: ChargeRequest) {
    this.keys.push(request.idempotencyKey);
    this.chargeCount += 1;
    if (this.failChargeAt === this.chargeCount) {
      throw new FakeStripeError("card_declined", "The card was declined.");
    }
    const id = `ch_${++this.seq}`;
    this.charges.set(id, request.amount);
    return { chargeId: id, currency: "gbp", fundsStatus: "available", fee: 0, net: request.amount };
  }
  async refundCharge(chargeId: string, amount: number, key: string) {
    this.keys.push(key);
    this.charges.set(chargeId, (this.charges.get(chargeId) ?? 0) - amount);
    return { status: "succeeded" };
  }
  async createTransfer(request: TransferRequest) {
    this.keys.push(request.idempotencyKey);
    this.transferRequests.push(request);
    const cap = this.charges.get(request.sourceCharge) ?? 0;
    if (request.amount > cap) {
      throw new FakeStripeError("amount_too_large", "Amount exceeds the source charge.");
    }
    const view: TransferView = {
      id: `tr_${++this.seq}`,
      amount: request.amount,
      amountReversed: 0,
      reversed: false,
      transferGroup: request.transferGroup,
      sourceTransaction: request.sourceCharge,
      destinationPayment: `py_${this.seq}`,
    };
    this.transfers.set(view.id, view);
    return view;
  }
  async reverseTransfer(id: string, amount: number, key: string) {
    this.keys.push(key);
    const t = this.transfers.get(id);
    if (!t || amount > t.amount - t.amountReversed) {
      throw new FakeStripeError("amount_too_large", "Reversal exceeds the transfer.");
    }
    const amountReversed = t.amountReversed + amount;
    this.transfers.set(id, { ...t, amountReversed, reversed: amountReversed === t.amount });
    return { amount };
  }
  async getTransfer(id: string) {
    return this.transfers.get(id) as TransferView;
  }
  async listTransfers() {
    return [...this.transfers.values()];
  }
  async balance(): Promise<MoneyPosition> {
    this.balanceCalls += 1;
    if (this.failBalanceAfterCalls !== null && this.balanceCalls > this.failBalanceAfterCalls) {
      throw new Error("balance unavailable");
    }
    return { available: 0, pending: 0 };
  }
  async deleteConnectedAccount(id: string) {
    this.deleted.push(id);
  }
}

const fixedNow = () => new Date("2026-12-06T10:00:00.000Z");
const options = (port: FakePort, runId = "run-a") => ({
  port,
  runId,
  stripeApiVersion: "v",
  now: fixedNow,
  sleep: async () => {},
});

describe("runCheck", () => {
  it("records each scenario outcome and cleans up", async () => {
    const port = new FakePort();
    const summary = await runCheck(options(port));

    const byId = new Map(summary.steps.map((s) => [s.id, s]));
    expect(summary.mode).toBe("test");
    expect(byId.get("exact-charge.sale.transfer")).toMatchObject({ ok: true, control: true });
    expect(byId.get("more-than-charge.sale.transfer")).toMatchObject({
      ok: false,
      kind: "probe",
      error: { type: "StripeInvalidRequestError", code: "amount_too_large" },
    });
    expect(byId.get("partly-refunded-charge.over-remaining.transfer")?.ok).toBe(false);
    expect(byId.get("partly-refunded-charge.exactly-remaining.transfer")?.ok).toBe(true);
    expect(byId.get("transfer-then-refund.part-3000.transfer")).toBeDefined();
    expect(byId.get("pending-funds.sale.charge")?.request).toMatchObject({ funds: "pending" });
    expect(byId.get("partial-then-second-reversal.second-remaining.reversal")?.ok).toBe(true);
    expect(byId.get("partial-then-second-reversal.after-fully-reversed.reversal")?.ok).toBe(false);
    expect(summary.fatal).toBeUndefined();
    expect(summaryFailed(summary)).toBe(false);
    expect(port.deleted).toEqual(["acct_test"]);
  });

  it("records the transfer group, source charge and destination payment on each transfer", async () => {
    const summary = await runCheck(options(new FakePort()));
    const step = summary.steps.find((s) => s.id === "exact-charge.sale.transfer");
    expect(step?.response).toMatchObject({
      transferGroup: "run-a:exact-charge",
      sourceTransaction: expect.stringMatching(/^ch_/),
      destinationPayment: expect.stringMatching(/^py_/),
    });
  });

  it("gives every multi-sale transfer its own source charge", async () => {
    const port = new FakePort();
    await runCheck(options(port));
    const sales = port.transferRequests.filter(
      (r) => r.transferGroup === "run-a:multi-sale-payout",
    );
    expect(new Set(sales.slice(0, 3).map((r) => r.sourceCharge)).size).toBe(3);
  });

  it("uses idempotency keys that differ between runs and repeat inside one only to replay a request", async () => {
    const first = new FakePort();
    const second = new FakePort();
    await runCheck(options(first, "run-a"));
    await runCheck(options(second, "run-b"));
    // The one repeat is the lost-answer scenario asking again under the first request's key.
    const repeated = first.keys.filter((key, i) => first.keys.indexOf(key) !== i);
    expect(repeated).toEqual([expect.stringContaining("lost-response-then-lookup.first-ask")]);
    expect(first.keys.some((k) => second.keys.includes(k))).toBe(false);
  });

  it("stops without creating anything when Stripe does not confirm test mode", async () => {
    const port = new FakePort();
    port.liveMode = true;
    const summary = await runCheck(options(port));
    expect(summary.mode).toBe("unverified");
    expect(summary.fatal?.message).toContain("stripe_transfer_check_refused");
    expect(summary.steps).toEqual([]);
    expect(port.keys).toEqual([]);
    expect(summaryFailed(summary)).toBe(true);
  });

  it("is fatal when the account's transfers capability never becomes active", async () => {
    const port = new FakePort();
    port.capability = "pending";
    const summary = await runCheck({
      ...options(port),
      capabilityTimeoutMs: 10,
      capabilityPollMs: 5,
    });
    expect(summary.fatal?.message).toContain('"pending", not active');
    expect(summary.steps).toEqual([]);
    expect(port.deleted).toEqual(["acct_test"]);
  });

  it("is fatal when a setup step fails, instead of reporting it as Stripe's answer", async () => {
    const port = new FakePort();
    port.failChargeAt = 1;
    const summary = await runCheck(options(port));
    expect(summary.fatal?.message).toContain("exact-charge.sale.charge failed");
    expect(summary.steps).toHaveLength(1);
    expect(summary.steps[0]).toMatchObject({ kind: "setup", ok: false });
    expect(summaryFailed(summary)).toBe(true);
  });

  it("is fatal when the control transfer is refused", async () => {
    const port = new FakePort();
    const original = port.createTransfer.bind(port);
    port.createTransfer = async (request) => {
      if (request.transferGroup.endsWith("exact-charge")) {
        throw new FakeStripeError("balance_insufficient", "Not enough funds.");
      }
      return original(request);
    };
    const summary = await runCheck(options(port));
    expect(summary.fatal?.message).toContain("exact-charge.sale.transfer failed");
    expect(summaryFailed(summary)).toBe(true);
  });

  it("goes on recording the other scenarios after a failed control", async () => {
    const port = new FakePort();
    const original = port.createTransfer.bind(port);
    port.createTransfer = async (request) => {
      if (request.transferGroup.endsWith("exact-charge")) {
        throw new FakeStripeError("balance_insufficient", "Not enough funds.");
      }
      return original(request);
    };
    const summary = await runCheck(options(port));
    expect(summary.steps.some((s) => s.id === "multi-sale-payout.sale-1.transfer")).toBe(true);
  });

  it("still reverses every transfer when balance reads fail midway", async () => {
    const port = new FakePort();
    port.failBalanceAfterCalls = 14;
    const summary = await runCheck(options(port));
    expect(summary.fatal).toBeUndefined();
    expect(summary.steps.some((s) => s.balanceChange === undefined)).toBe(true);
    for (const t of port.transfers.values()) {
      expect(t.amountReversed).toBe(t.amount);
    }
    expect(port.deleted).toEqual(["acct_test"]);
  });

  it("finds transfers through Stripe's list, not only the run's own record", async () => {
    const port = new FakePort();
    await port.createCharge({ amount: 500, funds: "available", idempotencyKey: "k" });
    await port.createTransfer({
      amount: 500,
      destination: "acct_test",
      sourceCharge: "ch_1",
      transferGroup: "other",
      idempotencyKey: "k2",
    });
    const summary = await runCheck(options(port));
    expect(port.transfers.get("tr_2")?.amountReversed).toBe(500);
    expect(summary.cleanup.every((c) => c.ok)).toBe(true);
  });

  it("fails the run when a cleanup step fails", async () => {
    const port = new FakePort();
    port.deleteConnectedAccount = async () => {
      throw new FakeStripeError("account_balance_nonzero", "Balance is not zero.");
    };
    const summary = await runCheck(options(port));
    expect(summary.fatal).toBeUndefined();
    expect(summaryFailed(summary)).toBe(true);
  });
});
