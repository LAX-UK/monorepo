import { NO_STAFF_ROLES } from "@auction/types";
import { homeMetricsQuerySchema } from "@auction/validators";
import { zValidator } from "../../lib/z-validator.js";
import { requireAdminHomeMetrics } from "../../middleware/require-capability.js";
import type { AdminHomeMetricsRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { AdminHono } from "./_shared.js";

/**
 * `GET /admin/home/metrics?period=7d|30d|90d|sale&dept=<department>`: the figures and chart series
 * behind the Bid admin home. Whoever may open Home may ask (the home page's own rule); what comes
 * back follows their roles, and amounts only come back with `finance.read`.
 *
 * Finance staff are not on the platform shell, so this mounts with the finance routes.
 */
export function attachAdminHomeMetricsRoutes(
  app: AdminHono,
  container: AdminHomeMetricsRoutesContainer,
): void {
  app.get(
    "/home/metrics",
    requireAdminHomeMetrics,
    zValidator("query", homeMetricsQuerySchema),
    async (c) => {
      const { period, dept } = c.req.valid("query");
      const data = await container.admin.homeMetrics.getMetrics({
        staffRoles: c.get("userStaffRoles") ?? NO_STAFF_ROLES,
        period,
        department: dept,
      });
      c.header("Cache-Control", "private, no-store");
      return c.json({ data });
    },
  );
}
