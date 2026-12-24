import type { AdminActivityRow } from "@/lib/admin/admin-home-types";
import type { AdminKpiPeriodDays } from "@/lib/admin/admin-kpi-period";
import type { AdminAnomaly } from "@/lib/admin/anomaly-detection";
import type { AtgAttentionRead } from "@/lib/admin/sales/atg-attention";
import type { AdminHomeKpiTrendsOptions } from "@/lib/data/http/admin-kpi-trends.server";
import type { AdminHomeKpiTrends } from "@/lib/data/http/admin-kpi-trends.server";
import type { LaxAuctionsSummary } from "@/lib/data/http/admin-lax-auctions-summary.server";
import type { AdminNavCounts } from "@/lib/data/http/admin-nav-counts.types";
import type { AdminSaleOperationsSnapshot } from "@/lib/data/http/admin-operations-snapshot.types";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import type { AdminWorkItemsResponse } from "@/lib/data/http/admin-work-items.schema";
import type { AdminWorkItemsQuery } from "@/lib/data/http/admin-work-items.server";
import type {
  AdminFinanceIssuesPayload,
  AdminTodayMetricsPayload,
} from "@/lib/data/http/admin.server";
import type { DataRequestSummary } from "@auction/identity-contracts/data-requests";
import type { ConsignmentInboxSummary } from "@auction/validators";

type RecentLotRow = {
  id: string;
  title: string;
  status: string;
  endTime: string | Date;
  winnerId?: string | null;
  currentPrice: string;
};

/** Narrow data-source port for staff dashboard slice loaders (DIP). */
export type DashboardDataSources = {
  getMetricsToday(): Promise<AdminTodayMetricsPayload>;
  getMetricsLive(): Promise<{ bidsPerMinute: number }>;
  getNavCounts(): Promise<AdminNavCounts>;
  getFinanceIssues(): Promise<AdminFinanceIssuesPayload | null>;
  getHomeKpiTrends(
    periodDays: AdminKpiPeriodDays,
    options?: AdminHomeKpiTrendsOptions,
  ): Promise<AdminHomeKpiTrends>;
  getActiveLots(limit: number): Promise<readonly RecentLotRow[]>;
  getRecentLots(limit: number): Promise<readonly RecentLotRow[]>;
  getOperationsRadar(limit: number): Promise<readonly AdminSaleOperationsSnapshot[]>;
  getWorkItems(query?: AdminWorkItemsQuery): Promise<AdminWorkItemsResponse>;
  getSaleReadiness(limit?: number): Promise<readonly AdminSaleReadinessRow[]>;
  /** The viewer's client-message queues; null when they could not be read. */
  getConsignmentInboxSummary?(): Promise<ConsignmentInboxSummary | null>;
  /** Open data requests against their deadlines; null when Identity could not be read. */
  getDataRequestSummary?(): Promise<DataRequestSummary | null>;
  /** This week's and month's LAX Auctions counts; for people who may open Clients. */
  getLaxAuctionsSummary?(): Promise<LaxAuctionsSummary>;
  /** Sales that run on ATG and wait on staff; for people who manage ATG. */
  getAtgAttention?(): Promise<AtgAttentionRead>;
};

export type DashboardRawActivity = AdminActivityRow[];
export type DashboardRawAnomalies = AdminAnomaly[];
