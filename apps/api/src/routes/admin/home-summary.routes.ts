import { NO_STAFF_ROLES, type UserRole } from "@auction/types";
import { requireAdminHomeSummary } from "../../middleware/require-capability.js";
import type { AdminHomeSummaryRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { AdminHono } from "./_shared.js";

/**
 * `GET /admin/home/summary` (Needs you and Assigned to you) and `GET /admin/home/today` (the
 * timeline). Whoever may open Home may ask; what comes back follows their roles, and each queue
 * and each kind of event needs its own page's capability. The two are separate endpoints so each
 * block of the page loads, and fails, on its own.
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
    const data = await container.admin.homeToday.getToday({
      role: (c.get("userRole") ?? "client") as UserRole,
      staffRoles: c.get("userStaffRoles") ?? NO_STAFF_ROLES,
    });
    c.header("Cache-Control", "private, no-store");
    return c.json({ data });
  });
}
