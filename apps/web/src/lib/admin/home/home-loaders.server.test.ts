import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const authedServerFetch = vi.fn();
vi.mock("@/lib/data/http/authed-server-fetch", () => ({
  authedServerFetch: (...args: unknown[]) => authedServerFetch(...args),
}));

import {
  loadHomeLiveCount,
  loadHomeMetrics,
  loadHomeSales,
  loadHomeSummary,
  loadHomeToday,
} from "./home-loaders.server";

const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ data }) });

beforeEach(() => authedServerFetch.mockReset());

describe("Home loaders", () => {
  it("ask for the chosen period and department", async () => {
    authedServerFetch.mockResolvedValue({ ok: false, status: 500 });
    await loadHomeMetrics({ period: "7d", dept: "jewellery" });
    expect(authedServerFetch.mock.calls[0]?.[0]).toBe(
      "/admin/home/metrics?period=7d&dept=jewellery",
    );
  });

  it("answer forbidden for a refusal", async () => {
    authedServerFetch.mockResolvedValue({ ok: false, status: 403 });
    expect(await loadHomeSummary()).toEqual({ status: "forbidden" });
  });

  it("do not treat an ended session as a refusal: they raise it for the sign-in redirect", async () => {
    authedServerFetch.mockResolvedValue({ ok: false, status: 401 });
    await expect(loadHomeSummary()).rejects.toBeInstanceOf(AdminSessionExpiredError);
    await expect(loadHomeMetrics({ period: "30d", dept: "all" })).rejects.toBeInstanceOf(
      AdminSessionExpiredError,
    );
  });

  it("answer unavailable for a server error, a throw and an unreadable body", async () => {
    authedServerFetch.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await loadHomeToday()).toEqual({ status: "unavailable" });
    authedServerFetch.mockRejectedValueOnce(new Error("timeout"));
    expect(await loadHomeToday()).toEqual({ status: "unavailable" });
    authedServerFetch.mockResolvedValueOnce(ok({ nonsense: true }));
    expect(await loadHomeSummary()).toEqual({ status: "unavailable" });
    authedServerFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    expect(await loadHomeMetrics({ period: "30d", dept: "all" })).toEqual({
      status: "unavailable",
    });
  });

  it("read the live count alone, from its own count-only endpoint", async () => {
    authedServerFetch.mockResolvedValueOnce(ok({ live: 2 }));
    expect(await loadHomeLiveCount()).toEqual({ status: "ready", data: 2 });
    expect(authedServerFetch.mock.calls[0]?.[0]).toBe("/admin/home/sales/live-count");
    authedServerFetch.mockResolvedValueOnce(ok({ live: -1 }));
    expect(await loadHomeLiveCount()).toEqual({ status: "unavailable" });
    authedServerFetch.mockResolvedValueOnce({ ok: false, status: 403 });
    expect(await loadHomeLiveCount()).toEqual({ status: "forbidden" });
  });

  it("read today's timeline", async () => {
    authedServerFetch.mockResolvedValue(
      ok({
        generatedAt: "2026-12-21T12:00:00.000Z",
        timeZone: "Europe/London",
        date: "2026-12-21",
        events: [],
        total: 0,
      }),
    );
    const result = await loadHomeToday();
    expect(result.status).toBe("ready");
  });

  it("read sales with their department counts, and fail the block when anything is unreadable", async () => {
    authedServerFetch.mockResolvedValueOnce(ok({ items: [], total: 0, live: 0, departments: [] }));
    expect(await loadHomeSales(5)).toEqual({
      status: "ready",
      data: { rows: [], total: 0, live: 0, departments: [] },
    });
    expect(authedServerFetch.mock.calls[0]?.[0]).toBe("/admin/home/sales?limit=5&dept=all");
    authedServerFetch.mockResolvedValueOnce(
      ok({ items: [{ nope: 1 }], total: 1, live: 0, departments: [] }),
    );
    expect(await loadHomeSales(5)).toEqual({ status: "unavailable" });
    authedServerFetch.mockResolvedValueOnce(ok({}));
    expect(await loadHomeSales(5)).toEqual({ status: "unavailable" });
    // Rows without counts would draw a filter with wrong numbers: the block fails instead.
    authedServerFetch.mockResolvedValueOnce(ok({ items: [] }));
    expect(await loadHomeSales(5)).toEqual({ status: "unavailable" });
  });

  it("pass the Sales department to the API and read each department's count", async () => {
    authedServerFetch.mockResolvedValueOnce(
      ok({ items: [], total: 9, live: 3, departments: [{ slug: "paintings", count: 9 }] }),
    );
    const result = await loadHomeSales(5, "paintings");
    expect(authedServerFetch.mock.calls[0]?.[0]).toBe("/admin/home/sales?limit=5&dept=paintings");
    expect(result).toMatchObject({
      status: "ready",
      data: { total: 9, live: 3, departments: [{ slug: "paintings", count: 9 }] },
    });
  });
});
