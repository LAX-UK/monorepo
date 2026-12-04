import { describe, expect, it, vi } from "vitest";
import type { FinanceCronDispatchContext } from "../finance/finance-cron-dispatch.js";
import { runBulkPayoutSettlementJob } from "./bulk-payout-settlement.js";

function financeCron(owner: "worker" | "api_rollback" = "worker") {
  const runBulkPayoutSettlement = vi.fn(async () => ({}));
  const context = {
    env: {
      FINANCE_CRON_EXECUTION_OWNER: owner,
      FINANCE_CRON_API_ROLLBACK: false,
      API_INTERNAL_BASE_URL: "http://127.0.0.1:3001",
    },
    cronSecret: "secret",
    log: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
    handlers: owner === "worker" ? { runBulkPayoutSettlement } : undefined,
  } as unknown as FinanceCronDispatchContext;
  return { context, runBulkPayoutSettlement };
}

describe("runBulkPayoutSettlementJob", () => {
  it("runs the settlement when automatic settlement is on", async () => {
    const { context, runBulkPayoutSettlement } = financeCron();
    await runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true });
    expect(runBulkPayoutSettlement).toHaveBeenCalledTimes(1);
  });

  it("refuses a queued run when automatic settlement is off", async () => {
    const { context, runBulkPayoutSettlement } = financeCron();
    await runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: false });
    expect(runBulkPayoutSettlement).not.toHaveBeenCalled();
    expect(context.log.warn).toHaveBeenCalledWith(
      {},
      expect.stringContaining("bulk_payout_settlement_refused"),
    );
  });

  it("does not call the API either when off", async () => {
    const { context } = financeCron("api_rollback");
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
