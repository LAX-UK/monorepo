import { NO_STAFF_ROLES, type UserRole } from "@auction/types";
import { adminHomeSalesQuerySchema } from "@auction/validators";
import { zValidator } from "../../lib/z-validator.js";
import { requireAdminHomeSummary } from "../../middleware/require-capability.js";
import { saleReadinessForViewer } from "../../services/admin/admin-sale-readiness.service.js";
import { HomeTodayUnavailableError } from "../../services/admin/home-summary/admin-home-today.service.js";
import type { AdminHomeSummaryRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { AdminHono } from "./_shared.js";

/**
 * `GET /admin/home/summary` (Needs you and Assigned to you) and `GET /admin/home/today` (the
 * timeline). Whoever may open Home may ask; what comes back follows their roles, and each queue
 * and each kind of event needs its own page's capability. The two are separate endpoints so each
 * block of the page loads, and fails, on its own.
 *
 * `GET /admin/home/sales` is the Sales block: live and coming-up sales with what still needs doing.
 * `dept` filters the rows on the server and `departments` counts every department's live and
 * coming-up sales, so the filter's chips cover all of them (H20).
 * It is read by everyone who opens Home (the house at a glance, View only for Read-only staff, and
 * Finance too), not only the people who run the room; what only running the room needs (the console
 * link, the session state, the telephone lines) is left out for the rest, and hammer so far stays
 * with finance access.
 *
 * Finance staff are not on the platform shell, so these mount with the finance routes, beside the
 * home metrics.
 */
export function attachAdminHomeSummaryRoutes(
  app: AdminHono,
  container: AdminHomeSummaryRoutesContainer,
): void {
  app.get("/home/summary", requireAdminHomeSummary, async (c) => {
    const data = await container.admin.homeSummary.getSummary({
      userId: c.get("userId") as string,
      role: (c.get("userRole") ?? "client") as UserRole,
      staffRoles: c.get("userStaffRoles") ?? NO_STAFF_ROLES,
    });
    c.header("Cache-Control", "private, no-store");
    return c.json({ data });
  });

  app.get("/home/today", requireAdminHomeSummary, async (c) => {
    c.header("Cache-Control", "private, no-store");
    try {
      const data = await container.admin.homeToday.getToday({
        role: (c.get("userRole") ?? "client") as UserRole,
        staffRoles: c.get("userStaffRoles") ?? NO_STAFF_ROLES,
      });
      return c.json({ data });
    } catch (error) {
      // Every source failed: nothing is known about today, so the block is unavailable.
      if (error instanceof HomeTodayUnavailableError) {
        return c.json({ error: "home_today_unavailable" }, 503);
      }
      throw error;
    }
  });

  // Count only: how many listed sales are live, so the live strip's skeleton is drawn only for
  // a house that has one. No rows, so it is cheap and the same for everyone who may open Home.
  app.get("/home/sales/live-count", requireAdminHomeSummary, async (c) => {
    const live = await container.admin.saleReadiness.countLiveSales();
    c.header("Cache-Control", "private, no-store");
    return c.json({ data: { live } });
  });

  app.get(
    "/home/sales",
    requireAdminHomeSummary,
    zValidator("query", adminHomeSalesQuerySchema),
    async (c) => {
      const { limit, dept } = c.req.valid("query");
      const sales = await container.admin.saleReadiness.listHomeSales(limit, dept);
      const items = saleReadinessForViewer(
        sales.items,
        (c.get("userRole") ?? "client") as UserRole,
        c.get("userStaffRoles") ?? NO_STAFF_ROLES,
      );
      c.header("Cache-Control", "private, no-store");
      return c.json({
        data: { items, total: sales.total, live: sales.live, departments: sales.departments },
      });
    },
  );
}
