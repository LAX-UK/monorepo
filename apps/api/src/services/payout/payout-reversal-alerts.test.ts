import type { Database } from "@auction/db";
import { describe, expect, it, vi } from "vitest";
import { PayoutReversalAlerts } from "./payout-reversal-alerts.js";

function build() {
  const log = { error: vi.fn(), warn: vi.fn() };
  const tx = {} as Database;
  const runner = { runInTransaction: <T>(fn: (t: Database) => Promise<T>) => fn(tx) };
  const record = vi.fn(async () => undefined);
  return {
    alerts: new PayoutReversalAlerts(log as never, runner as never, { record }),
    log,
    record,
    tx,
  };
}

describe("PayoutReversalAlerts", () => {
  it("logs a reversal that could not be recorded with its transfer, and raises a finance task for it", async () => {
    const { alerts, log, record, tx } = build();

    await alerts.notRecorded({
      stripeTransferId: "tr_1",
      payoutId: "po_1",
      reversalId: "trr_1",
      amountMinor: 30_000,
      cause: "over_reversed",
    });

    expect(log.error).toHaveBeenCalledWith(
      expect.objectContaining({ stripeTransferId: "tr_1", reversalId: "trr_1" }),
      expect.any(String),
    );
    expect(record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        reason: "payout_reversal_not_recorded",
        amountCents: 30_000,
        currency: "GBP",
        stripeEventId: "payout_reversal:tr_1:trr_1",
      }),
      null,
    );
  });

  it("keys one task per transfer when no reversal is named", async () => {
    const { alerts, record } = build();
    await alerts.notRecorded({
      stripeTransferId: "tr_2",
      amountMinor: 100,
      cause: "unknown_transfer",
    });
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ stripeEventId: "payout_reversal:tr_2:all" }),
      null,
    );
  });

  it("raises a task in the transaction it is given for a reversal held because nothing is owed", async () => {
    const { alerts, log, record } = build();
    const own = { own: true } as unknown as Database;
    await alerts.unmatchedInTx(own, {
      stripeTransferId: "tr_3",
      reversalId: "trr_3",
      amountMinor: 20_000,
    });
    expect(log.warn).toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(
      own,
      expect.objectContaining({ reason: "payout_reversal_unmatched", amountCents: 20_000 }),
      null,
    );
  });
});
