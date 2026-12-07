import { describe, expect, it, vi } from "vitest";
import { PayoutSendRecovery } from "./payout-send-recovery.service.js";

const NOW = new Date("2026-12-07T12:00:00Z");

function setup(
  options: {
    stalled?: string[];
    unresolved?: Array<Record<string, unknown>>;
    execute?: unknown;
    reconcile?: unknown;
    status?: string;
  } = {},
) {
  const execute = vi.fn().mockResolvedValue(options.execute ?? { state: "settled" });
  const settleAsIs = vi.fn().mockResolvedValue({ state: "settled" });
  const reconcileTransfer = vi
    .fn()
    .mockResolvedValue(options.reconcile ?? { change: "unchanged", alert: false, payoutId: "p1" });
  const listStalledSendingPayouts = vi.fn().mockResolvedValue(options.stalled ?? []);
  const listUnresolvedDisbursements = vi.fn().mockResolvedValue(options.unresolved ?? []);
  const alerts = { stalled: vi.fn(), outcomeUnknown: vi.fn() };
  const log = { warn: vi.fn() };
  const recovery = new PayoutSendRecovery({
    send: { execute, reconcileTransfer, settleAsIs },
    sendRepo: { listStalledSendingPayouts, listUnresolvedDisbursements },
    payoutRepo: {
      findById: vi.fn().mockResolvedValue({
        id: "p1",
        status: options.status ?? "sending",
        netAmount: "285.00",
        createdAt: new Date("2026-12-07T09:00:00Z"),
      }),
    } as never,
    alerts,
    log,
  });
  return {
    recovery,
    execute,
    settleAsIs,
    reconcileTransfer,
    listStalledSendingPayouts,
    listUnresolvedDisbursements,
    alerts,
    log,
  };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  payoutId: "p1",
  status: "outcome_unknown",
  amountMinor: 9_500,
  createdAt: new Date("2026-12-07T06:00:00Z"),
  updatedAt: new Date("2026-12-07T08:00:00Z"),
  ...over,
});

describe("PayoutSendRecovery.sweep", () => {
  it("asks only for payouts untouched for fifteen minutes", async () => {
    const { recovery, listStalledSendingPayouts } = setup();
    await recovery.sweep(NOW);
    expect(listStalledSendingPayouts).toHaveBeenCalledWith(new Date("2026-12-07T11:45:00Z"), 50);
  });

  it("sends a stalled payout again, and raises nothing once it settles", async () => {
    const { recovery, execute, alerts } = setup({ stalled: ["p1"] });
    await expect(recovery.sweep(NOW)).resolves.toEqual({
      found: 1,
      settled: 1,
      stillSending: 0,
      failed: 0,
    });
    expect(execute).toHaveBeenCalledWith("p1");
    expect(alerts.stalled).not.toHaveBeenCalled();
  });

  it("raises a payout that is still sending after being sent again", async () => {
    const { recovery, alerts } = setup({
      stalled: ["p1"],
      execute: { state: "waiting", reason: "stripe_unreachable" },
    });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ stillSending: 1 });
    expect(alerts.stalled).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: "p1", amountMinor: 28_500 }),
    );
  });

  it("does not raise a payout another pass settled meanwhile", async () => {
    const { recovery, alerts } = setup({
      stalled: ["p1"],
      execute: { state: "waiting", reason: "x" },
      status: "in_transit",
    });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ settled: 1, stillSending: 0 });
    expect(alerts.stalled).not.toHaveBeenCalled();
  });

  it("goes on to the next payout when one fails, and says so", async () => {
    const { recovery, execute, log } = setup({ stalled: ["p1", "p2"] });
    execute.mockRejectedValueOnce(new Error("boom")).mockResolvedValue({ state: "settled" });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ failed: 1, settled: 1 });
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: "p1" }),
      "payout_send_sweep_failed",
    );
  });
});

describe("PayoutSendRecovery.reconcile", () => {
  it("looks at transfers nobody answered, and pending ones older than five minutes", async () => {
    const { recovery, listUnresolvedDisbursements } = setup();
    await recovery.reconcile(NOW);
    expect(listUnresolvedDisbursements).toHaveBeenCalledWith(new Date("2026-12-07T11:55:00Z"), 100);
  });

  it("settles the payouts whose transfers it adopted or gave up on, and nothing else", async () => {
    const { recovery, execute, reconcileTransfer } = setup({
      unresolved: [row({ id: "d1", payoutId: "p1" }), row({ id: "d2", payoutId: "p2" })],
    });
    reconcileTransfer
      .mockResolvedValueOnce({ change: "adopted", alert: false, payoutId: "p1" })
      .mockResolvedValueOnce({ change: "unchanged", alert: false, payoutId: "p2" });

    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({
      checked: 2,
      adopted: 1,
      expired: 0,
    });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledWith("p1");
  });

  it("settles the payout as it stands when a transfer was given up on, sending nothing", async () => {
    const { recovery, execute, settleAsIs } = setup({
      unresolved: [row()],
      reconcile: { change: "expired", alert: false, payoutId: "p1" },
    });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ expired: 1 });
    expect(settleAsIs).toHaveBeenCalledWith("p1");
    expect(execute).not.toHaveBeenCalled();
  });

  it("raises a transfer still unresolved, with its amount and since when", async () => {
    const { recovery, alerts } = setup({
      unresolved: [row()],
      reconcile: { change: "unchanged", alert: true, payoutId: "p1" },
    });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ alerted: 1 });
    expect(alerts.outcomeUnknown).toHaveBeenCalledWith({
      payoutId: "p1",
      disbursementId: "d1",
      amountMinor: 9_500,
      since: new Date("2026-12-07T08:00:00Z"),
    });
  });

  it("leaves a pending transfer to the send, which resumes it under its own key", async () => {
    const { recovery, execute, reconcileTransfer } = setup({
      unresolved: [row({ status: "pending" })],
    });
    await recovery.reconcile(NOW);
    expect(reconcileTransfer).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledWith("p1");
  });

  it("goes on after one transfer fails", async () => {
    const { recovery, reconcileTransfer, log } = setup({
      unresolved: [row({ id: "d1" }), row({ id: "d2" })],
    });
    reconcileTransfer
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ change: "unchanged", alert: false, payoutId: "p1" });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ failed: 1, checked: 2 });
    expect(log.warn).toHaveBeenCalled();
  });
});
