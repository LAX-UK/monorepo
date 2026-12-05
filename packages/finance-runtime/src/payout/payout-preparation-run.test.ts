import type { PayoutClearingSettings } from "@auction/domain";
import type { IPayoutRepository } from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import {
  makeSettlementRepo,
  payoutRow,
  pending,
  settlementDeps,
} from "./payout-bulk-settlement-parity.helpers.js";
import { alwaysClearedSettings } from "./payout-clearing-fixtures.js";
import { runPayoutPreparation } from "./payout-preparation-run.js";

const NOW = new Date("2026-12-05T10:00:00Z");
const UNSET: PayoutClearingSettings = {
  holdDays: { stripe: null, recorded_bank_transfer: null, private_sale_bank_reference: null },
  settlementPeriodBusinessDays: null,
  settlementStart: null,
};

function setup(over: Partial<IPayoutRepository> = {}, settings?: PayoutClearingSettings) {
  const repo = makeSettlementRepo({
    listLegalEntityIdsWithUnlinkedCapturedPayments: async () => ["s1", "s2"],
    findUnlinkedCapturedPayments: async () => pending([{ id: "p1" }]),
    ...over,
  });
  const deps = {
    ...settlementDeps(repo),
    ...(settings ? { clearingSettingsForTx: () => ({ read: async () => settings }) } : {}),
  };
  return { repo, deps };
}

describe("the hourly preparation step", () => {
  it("does nothing, and says what is unset, while a setting is unset", async () => {
    const create = vi.fn();
    const { deps } = setup({ create }, UNSET);
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({ preparable: false, sellers: 0, opened: 0, extended: 0 });
    expect(summary.blockers.map((b) => b.code)).toContain("hold_unset");
    expect(summary.blockers.map((b) => b.code)).toContain("settlement_start_unset");
    expect(create).not.toHaveBeenCalled();
  });

  it("opens a payout for each seller with something that has cleared", async () => {
    const create = vi.fn(async (input: { legalEntityId: string }) =>
      payoutRow({ legalEntityId: input.legalEntityId }),
    );
    const { deps } = setup({ create });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({ preparable: true, sellers: 2, opened: 2, extended: 0 });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("adds to a seller's open payout instead of opening another", async () => {
    const create = vi.fn();
    const extend = vi.fn(async () => undefined);
    const open = payoutRow({ id: "open-1", legalEntityId: "s1" });
    const { deps } = setup({
      create,
      extendPeriodEnd: extend,
      findOpenPayoutPosition: async () => ({ state: "open", payout: open }),
      findById: async () => open,
      listLines: async () => [],
      updateTotals: async () => open,
    });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({ opened: 0, extended: 2 });
    expect(create).not.toHaveBeenCalled();
    expect(extend).toHaveBeenCalledWith("open-1", NOW);
  });

  it("counts a seller with nothing cleared, a payout being paid, and a failure apart, and carries on", async () => {
    const positions = new Map<string, "frozen" | "none">([
      ["s1", "frozen"],
      ["s2", "none"],
    ]);
    let calls = 0;
    const { deps } = setup({
      listLegalEntityIdsWithUnlinkedCapturedPayments: async () => ["s1", "s2", "s3"],
      findOpenPayoutPosition: async () => {
        const state = [...positions.values()][calls++] ?? "none";
        return state === "frozen"
          ? { state: "frozen", payout: payoutRow({ id: "f" }) }
          : { state: "none" };
      },
      // The second seller has nothing waiting; the third's run fails.
      findUnlinkedCapturedPayments: async () => {
        if (calls === 2) return [];
        if (calls >= 3) throw new Error("database went away");
        return pending([{ id: "p1" }]);
      },
    });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({
      sellers: 3,
      skipped: 1,
      nothingReady: 1,
      failed: 1,
      opened: 0,
    });
  });

  it("adds nothing for a seller left with several open payouts, until they are combined", async () => {
    const create = vi.fn();
    const insert = vi.fn();
    const open = (id: string) => payoutRow({ id, legalEntityId: "s1" });
    const { deps } = setup({
      create,
      insertLine: insert,
      tryInsertSaleLine: insert,
      listLegalEntityIdsWithUnlinkedCapturedPayments: async () => ["s1"],
      findOpenPayoutPosition: async () => ({
        state: "needs_combining",
        payouts: [open("a"), open("b")],
      }),
    });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({ sellers: 1, skipped: 1, opened: 0, extended: 0, failed: 0 });
    expect(create).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("opens a payout for a seller whose only waiting money is a line held for them", async () => {
    const create = vi.fn(async (input: { legalEntityId: string }) =>
      payoutRow({ legalEntityId: input.legalEntityId }),
    );
    const join = vi.fn(async () => 1);
    const { deps } = setup({
      create,
      joinHeldLinesToPayout: join,
      listLegalEntityIdsWithUnlinkedCapturedPayments: async () => [],
      listLegalEntityIdsWithHeldLines: async () => ["s1"],
      findUnlinkedCapturedPayments: async () => [],
      hasHeldLines: async () => true,
      findById: async () => payoutRow(),
      listLines: async () => [],
    });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary).toMatchObject({ sellers: 1, opened: 1 });
    expect(join).toHaveBeenCalledWith("s1", expect.any(String));
  });

  it("is a pass with the always-cleared settings that moves no money", async () => {
    const { deps } = setup({}, undefined);
    expect(await alwaysClearedSettings().read()).toMatchObject({ settlementStart: "payment_date" });
    const summary = await runPayoutPreparation(deps, { now: NOW });
    expect(summary.preparable).toBe(true);
  });
});
