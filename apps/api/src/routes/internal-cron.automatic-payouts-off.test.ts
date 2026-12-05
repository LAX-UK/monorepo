import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { ContainerInternalCronRoutesSlice } from "../container.js";
import type { Env } from "../env.js";
import { InternalCronApplicationService } from "../services/finance/internal-cron-application.service.js";
import { createInternalCronRoutes } from "./internal-cron.js";

const CRON_SECRET = "test-cron-secret";
const headers = { "x-cron-secret": CRON_SECRET };

function setup(env: { automatic: boolean; settlementDisabled?: boolean }) {
  const redis = {
    set: vi.fn(async () => "OK" as const),
    del: vi.fn(async () => 1),
  };
  const settlementCronService = {
    runBulkSettlement: vi.fn(async () => ({
      settlement: { eligibleEntityCount: 0, createdCount: 0, items: [] },
      transfers: { items: [], summary: { totalTransferAttempts: 0, byOutcome: {} } },
    })),
  };
  const internalCron = new InternalCronApplicationService(
    redis as never,
    settlementCronService as never,
    { expireStalePayments: vi.fn(), retryRefundReconciles: vi.fn() } as never,
  );
  const container = {
    finance: { internalCron },
    platformCron: { lifecycle: {}, hygiene: {} },
  } as unknown as ContainerInternalCronRoutesSlice;
  const app = new Hono().route(
    "/internal/jobs",
    createInternalCronRoutes(container, {
      CRON_INTERNAL_SECRET: CRON_SECRET,
      FINANCE_CRON_EXECUTION_OWNER: "api_rollback",
      DISABLE_PAYOUT_SETTLEMENT: env.settlementDisabled ?? false,
      PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED: env.automatic,
    } as Env),
  );
  return { app, redis, settlementCronService };
}

describe("bulk-payout-settlement when automatic payouts are off", () => {
  it("refuses with 409 automatic_payouts_off and creates no transfers", async () => {
    const { app, redis, settlementCronService } = setup({ automatic: false });

    const res = await app.request("/internal/jobs/bulk-payout-settlement", {
      method: "POST",
      headers,
    });

    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toEqual({ error: "automatic_payouts_off" });
    expect(settlementCronService.runBulkSettlement).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it("refuses even when the payout kill switch is clear", async () => {
    const { app, settlementCronService } = setup({ automatic: false, settlementDisabled: false });
    const res = await app.request("/internal/jobs/bulk-payout-settlement", {
      method: "POST",
      headers,
    });
    expect(res.status).toBe(409);
    expect(settlementCronService.runBulkSettlement).not.toHaveBeenCalled();
  });

  it("still requires the cron secret before it says anything about the setting", async () => {
    const { app } = setup({ automatic: false });
    const res = await app.request("/internal/jobs/bulk-payout-settlement", { method: "POST" });
    expect(res.status).not.toBe(409);
  });

  it("runs the settlement when automatic payouts are on", async () => {
    const { app, settlementCronService } = setup({ automatic: true });
    const res = await app.request("/internal/jobs/bulk-payout-settlement", {
      method: "POST",
      headers,
    });
    expect(res.status).toBe(200);
    expect(settlementCronService.runBulkSettlement).toHaveBeenCalledOnce();
  });
});
