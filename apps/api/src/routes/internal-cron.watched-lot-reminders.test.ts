import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { ContainerInternalCronRoutesSlice } from "../container.js";
import type { Env } from "../env.js";
import { createInternalCronRoutes } from "./internal-cron.js";

const CRON_SECRET = "test-cron-secret";

function setup() {
  const sendDue = vi.fn().mockResolvedValue({ sent: 3, dropped: 1 });
  const closingToday = vi.fn().mockResolvedValue({ sent: 0, failed: 0 });
  const container = {
    finance: {},
    platformCron: {
      lifecycle: {},
      hygiene: {},
      staffRoles: {},
      watchedLotReminders: { sendDue },
      partnerClosingTodayEmails: { sendDue: closingToday },
    },
    absenteeBidService: {},
  } as unknown as ContainerInternalCronRoutesSlice;
  const env = { CRON_INTERNAL_SECRET: CRON_SECRET } as Env;
  const app = new Hono().route("/internal/jobs", createInternalCronRoutes(container, env));
  return { app, sendDue, closingToday };
}

describe("POST /internal/jobs/watched-lot-reminders", () => {
  it("rejects a request without the cron secret and sends nothing", async () => {
    const { app, sendDue } = setup();
    const res = await app.request("/internal/jobs/watched-lot-reminders", { method: "POST" });
    expect(res.status).toBeGreaterThanOrEqual(401);
    expect(res.status).toBeLessThan(404);
    expect(sendDue).not.toHaveBeenCalled();
  });

  it("sends the due reminders and returns the counts", async () => {
    const { app, sendDue, closingToday } = setup();
    const res = await app.request("/internal/jobs/watched-lot-reminders", {
      method: "POST",
      headers: { "x-cron-secret": CRON_SECRET },
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      data: {
        reminders: { status: "completed", sent: 3, dropped: 1 },
        closingToday: { status: "completed", sent: 0, failed: 0 },
      },
    });
    expect(closingToday).toHaveBeenCalledOnce();
    expect(sendDue).toHaveBeenCalledOnce();
  });

  it("still sends the closing-today emails when the reminders throw", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { app, sendDue, closingToday } = setup();
    sendDue.mockRejectedValue(new Error("reminders down"));
    const res = await app.request("/internal/jobs/watched-lot-reminders", {
      method: "POST",
      headers: { "x-cron-secret": CRON_SECRET },
    });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      data: {
        reminders: { status: "failed" },
        closingToday: { status: "completed", sent: 0, failed: 0 },
      },
    });
    expect(closingToday).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "[internal-cron] watched-lot-reminders failed",
      expect.anything(),
    );
    log.mockRestore();
  });

  it("keeps the reminders' result when the closing-today job throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { app, sendDue, closingToday } = setup();
    closingToday.mockRejectedValue(new Error("reader down"));
    const res = await app.request("/internal/jobs/watched-lot-reminders", {
      method: "POST",
      headers: { "x-cron-secret": CRON_SECRET },
    });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      data: {
        reminders: { status: "completed", sent: 3, dropped: 1 },
        closingToday: { status: "failed" },
      },
    });
    expect(sendDue).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "[internal-cron] partner-closing-today failed",
      expect.anything(),
    );
    log.mockRestore();
  });
});
