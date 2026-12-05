import { afterEach, describe, expect, it, vi } from "vitest";
import type { FinanceCronDispatchContext } from "../finance/finance-cron-dispatch.js";
import { PayoutSettlementDisabledError } from "../finance/worker-bulk-payout-settlement.js";
import {
  AutomaticPayoutRunPartlyFailedError,
  AutomaticPayoutRunRefusedError,
  AutomaticPayoutRunSkippedError,
} from "./automatic-payout-run.js";
import { runBulkPayoutSettlementJob } from "./bulk-payout-settlement.js";

function financeCron(owner: "worker" | "api_rollback" = "worker", result: unknown = {}) {
  const runBulkPayoutSettlement = vi.fn(async () => result);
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runBulkPayoutSettlementJob", () => {
  it("runs the settlement when automatic settlement is on", async () => {
    const { context, runBulkPayoutSettlement } = financeCron();
    const outcome = await runBulkPayoutSettlementJob({
      financeCron: context,
      automaticSettlementEnabled: true,
    });
    expect(outcome).toBe("completed");
    expect(runBulkPayoutSettlement).toHaveBeenCalledTimes(1);
  });

  it("refuses a queued run when automatic settlement is off, and says so as an error", async () => {
    const { context, runBulkPayoutSettlement } = financeCron();
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: false }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunRefusedError);
    expect(runBulkPayoutSettlement).not.toHaveBeenCalled();
    expect(context.log.error).toHaveBeenCalledWith(
      { reason: "automatic_payouts_off" },
      expect.stringContaining("bulk_payout_settlement_refused"),
    );
  });

  it("does not call the API either when off", async () => {
    const { context } = financeCron("api_rollback");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: false }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunRefusedError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports a run that waited on another run's lock as deferred", async () => {
    const { context } = financeCron("worker", {
      deferred: true,
      reason: "settlement_already_running",
    });
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).resolves.toBe("deferred");
  });

  it("fails a run in which a transfer failed", async () => {
    const { context } = financeCron("worker", {
      settlement: {},
      transfers: { summary: { byOutcome: { transfer_initiated: 2, transfer_failed: 1 } } },
    });
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunPartlyFailedError);
    expect(context.log.error).toHaveBeenCalledWith(
      { failedTransfers: 1 },
      "bulk_payout_settlement_partly_failed",
    );
  });

  it("treats the API's automatic_payouts_off answer as a refusal, never as success", async () => {
    const { context } = financeCron("api_rollback");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        text: async () => JSON.stringify({ error: "automatic_payouts_off" }),
      }),
    );
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunRefusedError);
  });

  it("still treats the API's lock answer as deferred", async () => {
    const { context } = financeCron("api_rollback");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        text: async () => JSON.stringify({ reason: "settlement_already_running" }),
      }),
    );
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).resolves.toBe("deferred");
  });

  it("fails a run in which a transfer failed when the API ran it", async () => {
    const { context } = financeCron("api_rollback");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            data: {
              settlement: {},
              transfers: { summary: { byOutcome: { transfer_initiated: 1, transfer_failed: 2 } } },
            },
          }),
      }),
    );
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).rejects.toMatchObject({ failedTransfers: 2 });
  });

  it("completes when the API ran it and every transfer went through", async () => {
    const { context } = financeCron("api_rollback");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            data: { transfers: { summary: { byOutcome: { transfer_initiated: 1 } } } },
          }),
      }),
    );
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).resolves.toBe("completed");
  });

  it("is not healthy when the API did nothing (503: kill switch or not configured)", async () => {
    const { context } = financeCron("api_rollback");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => "" }),
    );
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunSkippedError);
  });

  it("is not healthy when the worker's payout kill switch is on", async () => {
    const { context, runBulkPayoutSettlement } = financeCron();
    runBulkPayoutSettlement.mockRejectedValue(new PayoutSettlementDisabledError());
    await expect(
      runBulkPayoutSettlementJob({ financeCron: context, automaticSettlementEnabled: true }),
    ).rejects.toBeInstanceOf(AutomaticPayoutRunSkippedError);
  });
});
