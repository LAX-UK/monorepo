import type { DashboardSlice } from "@/lib/admin/dashboard/slice-state";
import type { LaxAuctionsSummary } from "@/lib/data/http/admin-lax-auctions-summary.server";

type StartedSummary = Extract<LaxAuctionsSummary, { recordingStarted: true }>;

/**
 * The LAX Auctions strip's data: the summary as the API gave it, or "not started" (the strip is
 * not shown), or unavailable (the strip shows its cells as "—").
 */
export type LaxAuctionsSlice = DashboardSlice<StartedSummary> | { status: "not-started" };

export const LAX_AUCTIONS_UNAVAILABLE: LaxAuctionsSlice = {
  status: "unavailable",
  message: "LAX Auctions numbers could not load.",
  retryable: true,
};

export function buildLaxAuctionsSlice(summary: LaxAuctionsSummary): LaxAuctionsSlice {
  if (!summary.recordingStarted) return { status: "not-started" };
  return { status: "ready", data: summary };
}
