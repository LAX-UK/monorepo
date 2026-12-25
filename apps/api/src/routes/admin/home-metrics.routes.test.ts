import { ADMIN_DASHBOARD_ACCESS, ADMIN_HOME_METRICS_ACCESS, type StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import { AdminHomeMetricsService } from "../../services/admin/home-metrics/admin-home-metrics.service.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createAdminRoutes } from "../admin.js";

function appFor(
  user: { role: "staff" | "client"; staffRoles?: StaffRoles },
  getMetrics = vi.fn().mockResolvedValue({ period: "30d" }),
) {
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      homeMetrics: { getMetrics },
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
  return { app, getMetrics };
}

describe("GET /admin/home/metrics", () => {
  it("uses the home page's own permission", () => {
    expect(ADMIN_HOME_METRICS_ACCESS).toBe(ADMIN_DASHBOARD_ACCESS);
  });

  it("defaults to 30 days and all departments and passes the caller's roles", async () => {
    const { app, getMetrics } = appFor({ role: "staff", staffRoles: ["specialist", "finance"] });
    const res = await app.request("http://test/admin/home/metrics");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(getMetrics).toHaveBeenCalledWith({
      staffRoles: ["specialist", "finance"],
      period: "30d",
      department: "all",
    });
  });

  it("passes the period and department from the query", async () => {
    const { app, getMetrics } = appFor({ role: "staff", staffRoles: ["administrator"] });
    const res = await app.request("http://test/admin/home/metrics?period=sale&dept=watches-clocks");
    expect(res.status).toBe(200);
    expect(getMetrics).toHaveBeenCalledWith({
      staffRoles: ["administrator"],
      period: "sale",
      department: "watches-clocks",
    });
  });

  it("refuses an unknown period or department", async () => {
    const { app, getMetrics } = appFor({ role: "staff", staffRoles: ["administrator"] });
    expect((await app.request("http://test/admin/home/metrics?period=14d")).status).toBe(400);
    expect((await app.request("http://test/admin/home/metrics?dept=pottery")).status).toBe(400);
    expect(getMetrics).not.toHaveBeenCalled();
  });

  it("reaches finance-only staff, who are not on the platform shell", async () => {
    const { app, getMetrics } = appFor({ role: "staff", staffRoles: ["finance"] });
    const res = await app.request("http://test/admin/home/metrics?period=7d");
    expect(res.status).toBe(200);
    expect(getMetrics).toHaveBeenCalledOnce();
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
  ] as const)("lets %s open it, as they can open Home", async (role) => {
    const { app } = appFor({ role: "staff", staffRoles: [role] });
    expect((await app.request("http://test/admin/home/metrics")).status).toBe(200);
  });

  it.each([
    ["administrator", ["hammer_total", "sell_through", "unpaid_over_7_days", "payouts_due"]],
    ["sales_manager", ["lots_sold", "sell_through", "bidders_approved", "bids_per_lot"]],
    ["saleroom_clerk", ["lots_tonight", "bidders_registered", "telephone_lines", "absentee_bids"]],
    ["specialist", ["consignments_received", "lots_published", "sell_through", "days_to_decide"]],
    [
      "client_services",
      ["messages_answered", "reply_time", "onboarding_issues", "registrations_approved"],
    ],
    ["finance", ["cash_in", "unpaid_over_7_days", "payouts_due", "refunded"]],
    ["fulfilment", ["to_dispatch", "collections_today", "delivered", "sale_to_delivered"]],
    ["compliance", ["source_of_funds_open", "aml_matches", "data_requests_open", "days_to_clear"]],
    ["read_only", ["sell_through", "lots_sold", "bidders_approved", "bids_per_lot"]],
  ] as const)(
    "answers %s with its four figures, and null for one with no data yet",
    async (role, ids) => {
      const reader = {
        flow: vi.fn().mockResolvedValue([]),
        intervals: vi.fn().mockResolvedValue([]),
        closedSales: vi.fn().mockResolvedValue([]),
        closedSalesPerDepartment: vi.fn().mockResolvedValue([]),
        lotResultsBySale: vi.fn().mockResolvedValue([]),
        departmentResults: vi.fn().mockResolvedValue([]),
        departmentResultsForSales: vi.fn().mockResolvedValue([]),
        pipeline: vi.fn().mockResolvedValue({
          invoicedPence: 0,
          paidPence: 0,
          owedPence: 0,
          paidOutPence: 0,
          failedPence: 0,
          laxSalesClosed: 0,
          atgSalesClosed: 0,
        }),
        consignmentFunnel: vi
          .fn()
          .mockResolvedValue({ received: 0, reviewed: 0, accepted: 0, converted: 0 }),
        closingSlots: vi.fn().mockResolvedValue([]),
        atgSalesClosed: vi.fn().mockResolvedValue(0),
      };
      const service = new AdminHomeMetricsService(reader, null);
      const { app } = appFor(
        { role: "staff", staffRoles: [role] },
        vi.fn((input) => service.getMetrics(input)),
      );
      const res = await app.request("http://test/admin/home/metrics");
      expect(res.status).toBe(200);
      const { data: body } = (await res.json()) as {
        data: { kpis: { id: string; value: number | null; notYetAvailable?: boolean }[] };
      };
      expect(body.kpis.map((k) => k.id)).toEqual([...ids]);
      for (const k of body.kpis) if (k.notYetAvailable) expect(k.value).toBeNull();
    },
  );

  it("refuses staff with no roles and clients", async () => {
    const none = appFor({ role: "staff", staffRoles: [] });
    expect((await none.app.request("http://test/admin/home/metrics")).status).toBe(403);
    const client = appFor({ role: "client" });
    expect((await client.app.request("http://test/admin/home/metrics")).status).toBe(403);
    expect(none.getMetrics).not.toHaveBeenCalled();
    expect(client.getMetrics).not.toHaveBeenCalled();
  });
});
