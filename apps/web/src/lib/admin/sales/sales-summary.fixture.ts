import type { AdminSalesListSummary } from "@/lib/data/http/admin-sales-summary.server";

/** A summary with every count at zero, for tests to override. */
export const ZERO_SALES_SUMMARY: AdminSalesListSummary = {
  activeCount: 0,
  atgActiveCount: 0,
  upcomingCount: 0,
  atgUpcomingCount: 0,
  draftCount: 0,
  draftNeedsSetupCount: 0,
  draftSetup: { noLotsCount: 0, noVenueCount: 0, saleId: null },
  completedCount: 0,
  avgLotsPerSale: 0,
  totalHammerValue: "0",
  atgHammerValue: "0",
  lensCounts: { all: 0, drafts: 0, upcoming: 0, live: 0, ended: 0, cancelled: 0 },
};
