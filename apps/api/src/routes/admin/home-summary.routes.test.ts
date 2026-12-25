import { ADMIN_DASHBOARD_ACCESS, ADMIN_HOME_SUMMARY_ACCESS, type StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { HomeTodayUnavailableError } from "../../services/admin/home-summary/admin-home-today.service.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createAdminRoutes } from "../admin.js";

const SALE_ID = "00000000-0000-4000-8000-000000000002";
const liveSale = {
  saleId: SALE_ID,
  title: "Modern Art Evening",
  status: "active",
  deliveryMode: "hybrid",
  runsOn: "lax",
  startTime: "2026-12-21T18:00:00.000Z",
  closesAt: "2026-12-21T21:00:00.000Z",
  department: "paintings",
  coverUrl: null,
  daysToStart: 0,
  lotsTotal: 180,
  lotsPublished: 180,
  lotsDraft: 0,
  lotsMissingPhotos: 0,
  lotsMissingEstimates: 0,
  lotsEstimateAboveCeiling: 0,
  pendingRegistrations: 0,
  pendingTelephoneBookings: 2,
  sessionStatus: "live",
  blockers: [],
  href: `/admin/sales/${SALE_ID}`,
  consoleHref: `/admin/saleroom/console/${SALE_ID}`,
  live: {
    firstLotClosesAt: null,
    lot: null,
    sold: 16,
    bids: 10,
    bidders: 4,
    hammerPence: 21_300_000,
  },
};

function appFor(user: { role: "staff" | "client"; staffRoles?: StaffRoles }) {
  const getSummary = vi.fn().mockResolvedValue({ queues: [] });
  const getToday = vi.fn().mockResolvedValue({ events: [] });
  const listReadiness = vi.fn().mockResolvedValue([liveSale]);
  const listHomeSales = vi.fn().mockResolvedValue({
    items: [liveSale],
    total: 7,
    live: 2,
    departments: [{ slug: "paintings", count: 7 }],
  });
  const countLiveSales = vi.fn().mockResolvedValue(2);
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      homeSummary: { getSummary },
      homeToday: { getToday },
      saleReadiness: { listReadiness, listHomeSales, countLiveSales },
    },
  } as unknown as Container;
  const authenticator: IAuthenticator = {
    getSessionUser: vi.fn().mockResolvedValue({
      id: "staff-user-id",
      role: user.role,
      staffRoles: user.staffRoles ?? [],
      scopes: ["bid.read"],
    }),
  };
  const app = new Hono();
  app.route("/admin", createAdminRoutes(container, authenticator));
  return { app, getSummary, getToday, listReadiness, listHomeSales, countLiveSales };
}

describe("GET /admin/home/summary and /admin/home/today", () => {
  it("use the home page's own permission", () => {
    expect(ADMIN_HOME_SUMMARY_ACCESS).toBe(ADMIN_DASHBOARD_ACCESS);
  });

  it("pass the caller's person and roles to the summary, and never cache it", async () => {
    const { app, getSummary } = appFor({ role: "staff", staffRoles: ["finance", "compliance"] });
    const res = await app.request("http://test/admin/home/summary");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(getSummary).toHaveBeenCalledWith({
      userId: "staff-user-id",
      role: "staff",
      staffRoles: ["finance", "compliance"],
    });
  });

  it("pass the caller's roles to today, and never cache it", async () => {
    const { app, getToday } = appFor({ role: "staff", staffRoles: ["fulfilment"] });
    const res = await app.request("http://test/admin/home/today");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(getToday).toHaveBeenCalledWith({ role: "staff", staffRoles: ["fulfilment"] });
  });

  it("answers 503, never cached, when every source of today failed", async () => {
    const { app, getToday } = appFor({ role: "staff", staffRoles: ["administrator"] });
    getToday.mockRejectedValueOnce(new HomeTodayUnavailableError());
    const res = await app.request("http://test/admin/home/today");
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ error: "home_today_unavailable" });
  });

  it.each([
    ["administrator"],
    ["sales_manager"],
    ["saleroom_clerk"],
    ["cataloguer"],
    ["specialist"],
    ["client_services"],
    ["fulfilment"],
    ["compliance"],
    ["read_only"],
    ["finance"],
  ] as const)("let %s open both, as they can open Home", async (role) => {
    const { app } = appFor({ role: "staff", staffRoles: [role] });
    expect((await app.request("http://test/admin/home/summary")).status).toBe(200);
    expect((await app.request("http://test/admin/home/today")).status).toBe(200);
  });

  it("refuse staff with no roles and clients, without calling the services", async () => {
    for (const user of [{ role: "staff", staffRoles: [] }, { role: "client" }] as const) {
      const { app, getSummary, getToday } = appFor(user);
      expect((await app.request("http://test/admin/home/summary")).status).toBe(403);
      expect((await app.request("http://test/admin/home/today")).status).toBe(403);
      expect(getSummary).not.toHaveBeenCalled();
      expect(getToday).not.toHaveBeenCalled();
    }
  });

  it("fail on their own: one endpoint failing does not touch the other", async () => {
    const { app, getSummary } = appFor({ role: "staff", staffRoles: ["administrator"] });
    getSummary.mockRejectedValueOnce(new Error("boom"));
    expect((await app.request("http://test/admin/home/summary")).status).toBeGreaterThanOrEqual(
      500,
    );
    expect((await app.request("http://test/admin/home/today")).status).toBe(200);
  });
});

describe("GET /admin/home/sales (the Sales block)", () => {
  type Body = {
    data?: {
      items: Record<string, unknown>[];
      total?: number;
      live?: number;
      departments?: unknown;
    };
  };
  const read = async (staffRoles: string[]) => {
    const { app, listHomeSales } = appFor({ role: "staff", staffRoles: staffRoles as never });
    const res = await app.request("http://test/admin/home/sales");
    return { res, listHomeSales, body: (await res.json()) as Body };
  };

  it.each([["read_only"], ["finance"], ["administrator"], ["saleroom_clerk"], ["client_services"]])(
    "is read by %s, who can open Home, never refused for lacking saleroom.operate",
    async (role) => {
      const { res, body } = await read([role]);
      expect(res.status).toBe(200);
      expect(body.data?.items).toHaveLength(1);
      expect(res.headers.get("cache-control")).toBe("private, no-store");
    },
  );

  it("leaves what only running the room needs out for read-only and finance staff", async () => {
    for (const role of ["read_only", "finance"]) {
      const { body } = await read([role]);
      const item = body.data?.items[0];
      expect(item?.consoleHref, role).toBeNull();
      expect(item?.sessionStatus, role).toBeNull();
      expect(item?.pendingTelephoneBookings, role).toBe(0);
    }
  });

  it("keeps the console for the people who run the room", async () => {
    const { body } = await read(["saleroom_clerk"]);
    expect(body.data?.items[0]?.consoleHref).toBe(`/admin/saleroom/console/${SALE_ID}`);
  });

  it("keeps hammer so far with finance access, and out of read-only's reach", async () => {
    const live = async (role: string) =>
      ((await read([role])).body.data?.items[0]?.live ?? {}) as Record<string, unknown>;
    expect((await live("finance")).hammerPence).toBe(21_300_000);
    expect(await live("read_only")).not.toHaveProperty("hammerPence");
  });

  it("passes the limit and department to the read and returns every department's count", async () => {
    const { app, listHomeSales } = appFor({ role: "staff", staffRoles: ["administrator"] });
    const res = await app.request("http://test/admin/home/sales?limit=5&dept=paintings");
    const body = (await res.json()) as Body;
    expect(listHomeSales).toHaveBeenCalledWith(5, "paintings");
    expect(body.data?.total).toBe(7);
    expect(body.data?.live).toBe(2);
    expect(body.data?.departments).toEqual([{ slug: "paintings", count: 7 }]);
  });

  it("reads every department when none is given, and refuses one that does not exist", async () => {
    const { app, listHomeSales } = appFor({ role: "staff", staffRoles: ["administrator"] });
    await app.request("http://test/admin/home/sales");
    expect(listHomeSales).toHaveBeenCalledWith(6, "all");
    const bad = await app.request("http://test/admin/home/sales?dept=nonsense");
    expect(bad.status).toBe(400);
  });

  it("refuses staff with no roles and clients, without reading the sales", async () => {
    for (const user of [{ role: "staff", staffRoles: [] }, { role: "client" }] as const) {
      const { app, listHomeSales } = appFor(user);
      expect((await app.request("http://test/admin/home/sales")).status).toBe(403);
      expect(listHomeSales).not.toHaveBeenCalled();
    }
  });
});

describe("GET /admin/home/sales/live-count", () => {
  it.each([["read_only"], ["finance"], ["administrator"], ["specialist"]])(
    "answers the live count alone, with no rows, for %s",
    async (role) => {
      const { app, listHomeSales, countLiveSales } = appFor({
        role: "staff",
        staffRoles: [role] as never,
      });
      const res = await app.request("http://test/admin/home/sales/live-count");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ data: { live: 2 } });
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(countLiveSales).toHaveBeenCalledTimes(1);
      expect(listHomeSales).not.toHaveBeenCalled();
    },
  );

  it("is refused for a client", async () => {
    const { app } = appFor({ role: "client" });
    const res = await app.request("http://test/admin/home/sales/live-count");
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
