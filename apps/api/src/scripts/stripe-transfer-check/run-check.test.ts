import { describe, expect, it } from "vitest";
import type { MoneyPosition, TransferCheckPort, TransferRequest, TransferView } from "./port.js";
import { runCheck } from "./run-check.js";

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
  readonly calls: string[] = [];
  readonly keys: string[] = [];
  readonly transferRequests: TransferRequest[] = [];
  deleted: string[] = [];
  liveMode = false;
  private charges = new Map<string, number>();
  private transfers = new Map<string, TransferView>();
  private seq = 0;

  async assertTestMode() {
    if (this.liveMode) throw new Error("stripe_transfer_check_refused: live");
  }
  async createConnectedAccount(key: string) {
    this.keys.push(key);
    return { id: "acct_test" };
  }
  async createCharge(amount: number, key: string) {
    this.keys.push(key);
    const id = `ch_${++this.seq}`;
    this.charges.set(id, amount);
    return { chargeId: id };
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
    const view = {
      id: `tr_${++this.seq}`,
      amount: request.amount,
      amountReversed: 0,
      reversed: false,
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
  async balance(): Promise<MoneyPosition> {
    return { available: 0, pending: 0 };
  }
  async deleteConnectedAccount(id: string) {
    this.deleted.push(id);
  }
}

const fixedNow = () => new Date("2026-12-06T10:00:00.000Z");

describe("runCheck", () => {
  it("records each scenario outcome and cleans up", async () => {
    const port = new FakePort();
    const summary = await runCheck({ port, runId: "run-a", stripeApiVersion: "v", now: fixedNow });

    const byId = new Map(summary.steps.map((s) => [s.id, s]));
    expect(byId.get("exact-charge.sale.transfer")?.ok).toBe(true);
    expect(byId.get("more-than-charge.sale.transfer")).toMatchObject({
      ok: false,
      error: { type: "StripeInvalidRequestError", code: "amount_too_large" },
    });
    expect(byId.get("partly-refunded-charge.over-remaining.transfer")?.ok).toBe(false);
    expect(byId.get("partly-refunded-charge.exactly-remaining.transfer")?.ok).toBe(true);
    expect(byId.get("partial-then-second-reversal.first-3000.reversal")?.ok).toBe(true);
    expect(byId.get("partial-then-second-reversal.second-remaining.reversal")?.ok).toBe(true);
    expect(byId.get("partial-then-second-reversal.after-fully-reversed.reversal")?.ok).toBe(false);
    expect(summary.fatal).toBeUndefined();
    expect(port.deleted).toEqual(["acct_test"]);
    expect(summary.cleanup.every((c) => c.ok)).toBe(true);
  });

  it("gives every multi-sale transfer its own source charge", async () => {
    const port = new FakePort();
    await runCheck({ port, runId: "run-a", stripeApiVersion: "v", now: fixedNow });
    const sales = port.transferRequests.filter(
      (r) => r.transferGroup === "run-a:multi-sale-payout",
    );
    const sources = sales.slice(0, 3).map((r) => r.sourceCharge);
    expect(new Set(sources).size).toBe(3);
  });

  it("uses idempotency keys that differ between runs and never repeat inside one", async () => {
    const first = new FakePort();
    const second = new FakePort();
    await runCheck({ port: first, runId: "run-a", stripeApiVersion: "v" });
    await runCheck({ port: second, runId: "run-b", stripeApiVersion: "v" });
    expect(new Set(first.keys).size).toBe(first.keys.length);
    expect(first.keys.some((k) => second.keys.includes(k))).toBe(false);
  });

  it("stops without creating anything when the key is not test mode", async () => {
    const port = new FakePort();
    port.liveMode = true;
    const summary = await runCheck({ port, runId: "run-a", stripeApiVersion: "v", now: fixedNow });
    expect(summary.fatal?.message).toContain("stripe_transfer_check_refused");
    expect(summary.steps).toEqual([]);
    expect(port.keys).toEqual([]);
    expect(port.deleted).toEqual([]);
  });
});
