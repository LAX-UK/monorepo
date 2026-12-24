import type { DashboardSlice } from "@/lib/admin/dashboard/slice-state";
import type { LaxAuctionsSummary } from "@/lib/data/http/admin-lax-auctions-summary.schema";

type StartedSummary = Extract<LaxAuctionsSummary, { recordingStarted: true }>;

/**
 * The LAX Auctions strip's data: the summary as the API gave it, "off" (the strip is not shown:
 * no access, hidden in Customise, or recording has not started), or unavailable (the strip shows
 * its cells as "—").
 */
export type LaxAuctionsSlice = DashboardSlice<StartedSummary> | { status: "off" };

export const LAX_AUCTIONS_OFF: LaxAuctionsSlice = { status: "off" };

export const LAX_AUCTIONS_UNAVAILABLE: LaxAuctionsSlice = {
  status: "unavailable",
  message: "LAX Auctions numbers could not load.",
  retryable: true,
};

export function buildLaxAuctionsSlice(summary: LaxAuctionsSummary): LaxAuctionsSlice {
  if (!summary.recordingStarted) return LAX_AUCTIONS_OFF;
  return { status: "ready", data: summary };
}
