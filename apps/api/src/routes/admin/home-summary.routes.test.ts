import { ADMIN_DASHBOARD_ACCESS, ADMIN_HOME_SUMMARY_ACCESS, type StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Container } from "../../container.js";
import type { IAuthenticator } from "../../services/interfaces/authenticator.js";
import { createAdminRoutes } from "../admin.js";

function appFor(user: { role: "staff" | "client"; staffRoles?: StaffRoles }) {
  const getSummary = vi.fn().mockResolvedValue({ queues: [] });
  const getToday = vi.fn().mockResolvedValue({ events: [] });
  const container = {
    env: { LOG_LEVEL: "silent", NODE_ENV: "test" } as never,
    admin: {
      requestLifecycle: {
        isSuspended: vi.fn().mockResolvedValue(false),
        reconcileAdminRequestCookie: vi.fn().mockResolvedValue(undefined),
      },
      homeSummary: { getSummary },
      homeToday: { getToday },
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
  return { app, getSummary, getToday };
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
