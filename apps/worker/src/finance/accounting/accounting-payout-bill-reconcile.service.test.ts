import { describe, expect, it, vi } from "vitest";
import { AccountingPayoutBillReconcile } from "./accounting-payout-bill-reconcile.service.js";

const GAP = {
  payoutId: "0b3f5a52-4d3a-4f55-9d52-2d6a0e2f0a11",
  legalEntityId: "7c1a2f4e-3b2a-4a77-8c1d-5d2e8a9b0c22",
  netAmount: "104.04",
  currency: "GBP",
  status: "failed",
};

function setup(gaps = [GAP]) {
  let now = new Date("2040-03-01T10:00:00Z");
  const payoutsWithoutBillDue = vi.fn(async () => gaps);
  const publish = vi.fn(async () => {});
  const reconcile = new AccountingPayoutBillReconcile({
    payouts: { payoutsWithoutBillDue },
    events: { publish },
    now: () => now,
    log: { info: () => {} },
    batch: 25,
  });
  return {
    reconcile,
    payoutsWithoutBillDue,
    publish,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
  };
}

describe("AccountingPayoutBillReconcile", () => {
  it("announces each payout that never was, with the net it stands at", async () => {
    const { reconcile, publish, payoutsWithoutBillDue } = setup();

    await expect(reconcile.tick()).resolves.toEqual({ announced: 1 });

    expect(publish).toHaveBeenCalledWith({
      aggregateType: "payout",
      aggregateId: GAP.payoutId,
      eventType: "payout.bill_due",
      payload: {
        legalEntityId: GAP.legalEntityId,
        netAmount: "104.04",
        currency: "GBP",
        status: "failed",
      },
      actorUserId: null,
      actingLegalEntityId: GAP.legalEntityId,
    });
    // Recent payouts only, one bounded batch.
    expect(payoutsWithoutBillDue).toHaveBeenCalledWith(new Date("2040-01-01T10:00:00Z"), 25);
  });

  it("looks at most once a minute", async () => {
    const { reconcile, payoutsWithoutBillDue, advance } = setup();
    await reconcile.tick();
    advance(30_000);
    await expect(reconcile.tick()).resolves.toEqual({ announced: 0 });
    expect(payoutsWithoutBillDue).toHaveBeenCalledTimes(1);
    advance(31_000);
    await reconcile.tick();
    expect(payoutsWithoutBillDue).toHaveBeenCalledTimes(2);
  });

  it("does nothing when every payout has been announced", async () => {
    const { reconcile, publish } = setup([]);
    await expect(reconcile.tick()).resolves.toEqual({ announced: 0 });
    expect(publish).not.toHaveBeenCalled();
  });
});
