import { describe, expect, it, vi } from "vitest";
import { PayoutSendRecovery } from "./payout-send-recovery.service.js";

const NOW = new Date("2026-12-07T12:00:00Z");

type Setup = {
  stalled?: Array<{ id: string; requeueCount?: number; minutesQuiet?: number }>;
  unresolved?: Array<Record<string, unknown>>;
  reconcile?: unknown;
  resume?: unknown;
  payout?: Record<string, unknown>;
};

function setup(options: Setup = {}) {
  const reconcileTransfer = vi
    .fn()
    .mockResolvedValue(
      options.reconcile ?? { change: "unchanged", alert: false, overdue: false, payoutId: "p1" },
    );
  const resumePending = vi.fn().mockResolvedValue(options.resume ?? { change: "unchanged" });
  const listStalledSends = vi.fn().mockResolvedValue(
    (options.stalled ?? []).map((item) => ({
      id: item.id,
      requeueCount: item.requeueCount ?? 0,
      lastActivityAt: new Date(NOW.getTime() - (item.minutesQuiet ?? 20) * 60_000),
    })),
  );
  const listUnresolvedDisbursements = vi.fn().mockResolvedValue(options.unresolved ?? []);
  const requeue = { requeue: vi.fn().mockResolvedValue(true) };
  const alerts = { stalled: vi.fn(), outcomeUnknown: vi.fn(), lateTransfer: vi.fn() };
  const log = { warn: vi.fn() };
  const recovery = new PayoutSendRecovery({
    send: { reconcileTransfer, resumePending },
    sendRepo: {
      listStalledSends,
      listUnresolvedDisbursements,
      findSendRequestedAt: vi.fn().mockResolvedValue(new Date("2026-12-07T09:00:00Z")),
    },
    payoutRepo: {
      findById: vi.fn().mockResolvedValue({
        id: "p1",
        status: "sending",
        netAmount: "285.00",
        currency: "GBP",
        failureReason: null,
        createdAt: new Date("2026-12-06T09:00:00Z"),
        ...options.payout,
      }),
    } as never,
    requeue,
    alerts,
    log,
  });
  return {
    recovery,
    reconcileTransfer,
    resumePending,
    listStalledSends,
    listUnresolvedDisbursements,
    requeue,
    alerts,
    log,
  };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  payoutId: "p1",
  status: "outcome_unknown",
  amountMinor: 9_500,
  currency: "GBP",
  createdAt: new Date("2026-12-07T06:00:00Z"),
  updatedAt: new Date("2026-12-07T08:00:00Z"),
  ...over,
});

describe("PayoutSendRecovery.sweep", () => {
  it("asks only for payouts untouched for fifteen minutes", async () => {
    const { recovery, listStalledSends } = setup();
    await recovery.sweep(NOW);
    expect(listStalledSends).toHaveBeenCalledWith(new Date("2026-12-07T11:45:00Z"), 50);
  });

  it("queues a stalled payout again through the outbox, counting the requeue", async () => {
    const { recovery, requeue, alerts } = setup({ stalled: [{ id: "p1" }] });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ found: 1, requeued: 1, alerted: 0 });
    expect(requeue.requeue).toHaveBeenCalledWith("p1", { mark: true });
    expect(alerts.stalled).not.toHaveBeenCalled();
  });

  it("raises a payout that stalls again after it was queued again, in its own currency, and queues it again once the wait is over", async () => {
    const { recovery, requeue, alerts } = setup({
      stalled: [{ id: "p1", requeueCount: 1, minutesQuiet: 31 }],
    });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ requeued: 1, alerted: 1 });
    expect(requeue.requeue).toHaveBeenCalledWith("p1", { mark: true });
    expect(alerts.stalled).toHaveBeenCalledWith({
      payoutId: "p1",
      amountMinor: 28_500,
      currency: "GBP",
      since: new Date("2026-12-07T09:00:00Z"),
    });
  });

  it("waits twice as long after each requeue, raising the payout meanwhile but never giving up", async () => {
    const { recovery, requeue, alerts } = setup({
      stalled: [{ id: "p1", requeueCount: 2, minutesQuiet: 40 }],
    });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ requeued: 0, alerted: 1 });
    expect(requeue.requeue).not.toHaveBeenCalled();
    expect(alerts.stalled).toHaveBeenCalledOnce();
    const later = setup({ stalled: [{ id: "p1", requeueCount: 40, minutesQuiet: 360 }] });
    await expect(later.recovery.sweep(NOW)).resolves.toMatchObject({ requeued: 1 });
  });

  it("leaves a payout another pass settled meanwhile", async () => {
    const { recovery, requeue, alerts } = setup({
      stalled: [{ id: "p1" }],
      payout: { status: "in_transit" },
    });
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ settled: 1 });
    expect(requeue.requeue).not.toHaveBeenCalled();
    expect(alerts.stalled).not.toHaveBeenCalled();
  });

  it("goes on to the next payout when one fails, and says so", async () => {
    const { recovery, requeue, log } = setup({ stalled: [{ id: "p1" }, { id: "p2" }] });
    requeue.requeue.mockRejectedValueOnce(new Error("boom")).mockResolvedValue(true);
    await expect(recovery.sweep(NOW)).resolves.toMatchObject({ failed: 1, requeued: 1 });
    expect(log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ payoutId: "p1" }),
      "payout_send_sweep_failed",
    );
  });
});

describe("PayoutSendRecovery.reconcile", () => {
  it("looks at transfers nobody answered, and pending ones older than fifteen minutes", async () => {
    const { recovery, listUnresolvedDisbursements } = setup();
    await recovery.reconcile(NOW);
    expect(listUnresolvedDisbursements).toHaveBeenCalledWith(new Date("2026-12-07T11:45:00Z"), 100);
  });

  it("goes on with a payout once one of its transfers is found", async () => {
    const { recovery, requeue } = setup({
      unresolved: [row()],
      reconcile: { change: "adopted", alert: false, overdue: false, payoutId: "p1" },
    });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ adopted: 1 });
    expect(requeue.requeue).toHaveBeenCalledWith("p1", { mark: false });
  });

  it("raises a transfer unknown for an hour, and marks it overdue after a day, never giving up on it", async () => {
    const { recovery, alerts, requeue } = setup({
      unresolved: [row()],
      reconcile: { change: "unchanged", alert: true, overdue: true, payoutId: "p1" },
    });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ alerted: 1, overdue: 1 });
    expect(alerts.outcomeUnknown).toHaveBeenCalledWith({
      payoutId: "p1",
      disbursementId: "d1",
      amountMinor: 9_500,
      currency: "GBP",
      since: new Date("2026-12-07T08:00:00Z"),
      overdue: true,
    });
    // Nothing found, so nothing is queued and nothing is treated as not sent.
    expect(requeue.requeue).not.toHaveBeenCalled();
  });

  it("resumes a transfer written and never asked for through the send's own resume, not the whole payout", async () => {
    const { recovery, resumePending, reconcileTransfer, requeue } = setup({
      unresolved: [row({ status: "pending" })],
      resume: { change: "sent" },
    });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ resumed: 1 });
    expect(resumePending).toHaveBeenCalledWith("d1", NOW);
    expect(reconcileTransfer).not.toHaveBeenCalled();
    expect(requeue.requeue).toHaveBeenCalledWith("p1", { mark: false });
  });

  it("goes on after one transfer fails", async () => {
    const { recovery, reconcileTransfer, log } = setup({
      unresolved: [row({ id: "d1" }), row({ id: "d2" })],
    });
    reconcileTransfer
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ change: "unchanged", alert: false, overdue: false, payoutId: "p1" });
    await expect(recovery.reconcile(NOW)).resolves.toMatchObject({ failed: 1, checked: 2 });
    expect(log.warn).toHaveBeenCalled();
  });
});
