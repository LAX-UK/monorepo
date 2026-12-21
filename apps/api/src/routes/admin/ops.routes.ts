import { attentionItemsForViewer } from "@auction/persistence/lib";
import { NO_STAFF_ROLES, type UserRole } from "@auction/types";
import {
  adminKpiTrendQuerySchema,
  adminSubmissionCountBySellersQuerySchema,
  adminSubmissionCountQuerySchema,
  adminWorkItemsQuerySchema,
} from "@auction/validators";
import { zValidator } from "../../lib/z-validator.js";
import {
  requireAdminDashboard,
  requireFinanceAccess,
  requireSubmissionsRead,
} from "../../middleware/require-capability.js";
import { LotAttentionNotFoundError } from "../../services/admin/admin-lot-attention.service.js";
import { SaleAttentionNotFoundError } from "../../services/admin/admin-sale-attention.service.js";
import type { AdminOpsMetricsRoutesContainer } from "../../services/interfaces/admin-routes/admin-route-container-slices.js";
import type { AdminHono } from "./_shared.js";

export function attachAdminOpsRoutes(
  platform: AdminHono,
  container: AdminOpsMetricsRoutesContainer,
): void {
  platform.get("/submissions/quality-gaps-count", requireSubmissionsRead, async (c) => {
    const count = await container.admin.ops.countQualityGapsForAdminApi();
    return c.json({ data: { count } });
  });

  platform.get(
    "/submissions/pending-count",
    requireSubmissionsRead,
    zValidator("query", adminSubmissionCountQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const count = await container.admin.ops.countPendingSubmissions({
        status: q.status,
      });
      return c.json({ data: { count } });
    },
  );

  platform.get(
    "/submissions/count-by-sellers",
    requireSubmissionsRead,
    zValidator("query", adminSubmissionCountBySellersQuerySchema),
    async (c) => {
      const { sellerIds } = c.req.valid("query");
      const count = await container.admin.ops.countSubmissionsBySellersForAdminApi(sellerIds);
      return c.json({ data: { count } });
    },
  );

  platform.get("/metrics/today", requireAdminDashboard, async (c) => {
    const data = await container.admin.ops.getTodayMetrics();
    return c.json({ data });
  });

  platform.get("/metrics/live", requireAdminDashboard, async (c) => {
    const bidsPerMinute = await container.admin.ops.getBidsPerMinute();
    return c.json({ data: { bidsPerMinute } });
  });

  platform.get("/nav-counts", requireAdminDashboard, async (c) => {
    const data = await container.admin.navCounts.getNavCounts();
    return c.json({ data });
  });

  platform.get(
    "/kpi/lots-hammer-trend",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getLotsHammerTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/lots-ended-trend",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getLotsEndedTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/lots-live-trend",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getLotsLiveTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/lots-trend",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getLotsTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/submissions-trend",
    requireSubmissionsRead,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getSubmissionsTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/payments-trend",
    requireFinanceAccess,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getPaymentsTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get(
    "/kpi/sales-trend",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getSalesTrend(q.periodDays);
      return c.json({ data });
    },
  );

  platform.get("/kpi/sales-summary", requireAdminDashboard, async (c) => {
    const data = await container.admin.listSummaries.getSalesListSummary();
    return c.json({ data });
  });

  platform.get("/kpi/lots-summary", requireAdminDashboard, async (c) => {
    const data = await container.admin.listSummaries.getLotsListSummary();
    return c.json({ data });
  });

  platform.get("/kpi/submissions-summary", requireSubmissionsRead, async (c) => {
    const userId = c.get("userId") as string;
    const data = await container.admin.listSummaries.getSubmissionsListSummary(userId);
    return c.json({ data });
  });

  platform.get("/sales/:saleId/metrics", requireAdminDashboard, async (c) => {
    const saleId = c.req.param("saleId");
    const data = await container.admin.saleDetailBoard.getMetrics(saleId);
    return c.json({ data });
  });

  platform.get(
    "/sales/:saleId/kpi-trends",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const saleId = c.req.param("saleId");
      const q = c.req.valid("query");
      const data = await container.admin.saleDetailBoard.getOverviewKpiTrends(saleId, q.periodDays);
      if (!data) {
        return c.json({ error: "not_found" }, 404);
      }
      return c.json({ data });
    },
  );

  platform.get("/sales/:saleId/attention", requireAdminDashboard, async (c) => {
    const saleId = c.req.param("saleId");
    const role = (c.get("userRole") ?? "client") as "client" | "staff" | "seller";
    const staffRoles = c.get("userStaffRoles") ?? NO_STAFF_ROLES;
    try {
      const data = await container.admin.saleDetailBoard.getAttention(saleId, {
        role,
        staffRoles,
      });
      return c.json({ data });
    } catch (err) {
      if (err instanceof SaleAttentionNotFoundError) {
        return c.json({ error: "not_found" }, 404);
      }
      throw err;
    }
  });

  platform.get("/lots/:lotId/metrics", requireAdminDashboard, async (c) => {
    const lotId = c.req.param("lotId");
    const data = await container.admin.lotDetailBoard.getMetrics(lotId);
    if (!data) {
      return c.json({ error: "not_found" }, 404);
    }
    return c.json({ data });
  });

  platform.get(
    "/lots/:lotId/overview-kpi-trends",
    requireAdminDashboard,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const lotId = c.req.param("lotId");
      const q = c.req.valid("query");
      const data = await container.admin.lotDetailBoard.getOverviewKpiTrends(lotId, q.periodDays);
      if (!data) {
        return c.json({ error: "not_found" }, 404);
      }
      return c.json({ data });
    },
  );

  platform.get("/lots/:lotId/attention", requireAdminDashboard, async (c) => {
    const lotId = c.req.param("lotId");
    const role = (c.get("userRole") ?? "client") as "client" | "staff" | "seller";
    const staffRoles = c.get("userStaffRoles") ?? NO_STAFF_ROLES;
    try {
      const data = await container.admin.lotDetailBoard.getAttention(lotId, {
        role,
        staffRoles,
      });
      return c.json({ data });
    } catch (err) {
      if (err instanceof LotAttentionNotFoundError) {
        return c.json({ error: "not_found" }, 404);
      }
      throw err;
    }
  });

  platform.get(
    "/kpi/payouts-trend",
    requireFinanceAccess,
    zValidator("query", adminKpiTrendQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const data = await container.admin.kpiTrends.getPayoutsTrend(q.periodDays);
      return c.json({ data });
    },
  );

  /** The menu's Works badge: the same count Home's "All N in Works" is drawn from. */
  platform.get("/work-items/assigned-count", requireAdminDashboard, async (c) => {
    const { total, overdue } = await container.admin.workItems.assignedTo(
      {
        userId: c.get("userId") as string,
        role: (c.get("userRole") ?? "client") as UserRole,
        staffRoles: c.get("userStaffRoles"),
      },
      0,
    );
    c.header("Cache-Control", "private, no-store");
    return c.json({ data: { total, overdue } });
  });

  platform.get(
    "/work-items",
    requireAdminDashboard,
    zValidator("query", adminWorkItemsQuerySchema),
    async (c) => {
      const q = c.req.valid("query");
      const userId = c.get("userId") as string;
      const role = (c.get("userRole") ?? "client") as import("@auction/types").UserRole;
      const staffRoles = c.get("userStaffRoles");
      const data = await container.admin.workItems.listWorkItems({
        actorUserId: userId,
        actorRole: role,
        actorStaffRoles: staffRoles,
        query: q,
      });
      return c.json({ data });
    },
  );
}

export function attachAdminAttentionRoutes(
  platform: AdminHono,
  container: AdminOpsMetricsRoutesContainer,
): void {
  platform.get("/attention", requireAdminDashboard, async (c) => {
    const role = (c.get("userRole") ?? "client") as UserRole;
    const staffRoles = c.get("userStaffRoles") ?? NO_STAFF_ROLES;
    const data = attentionItemsForViewer(
      await container.admin.ops.listAttentionFeed(),
      role,
      staffRoles,
    );
    return c.json({ data });
  });
}
