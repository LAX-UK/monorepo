import { isWidgetAllowed } from "@/lib/admin/dashboard-access";
import { isDashboardWidgetVisible } from "@/lib/admin/dashboard-widgets.vm";
import type { DashboardLoadContext } from "@/lib/admin/dashboard/dashboard-load-context";
import { recordDashboardSliceFailure } from "@/lib/admin/dashboard/dashboard-telemetry";
import {
  LAX_AUCTIONS_UNAVAILABLE,
  type LaxAuctionsSlice,
  buildLaxAuctionsSlice,
} from "@/lib/admin/dashboard/lax-auctions.slice";

/**
 * Reads the LAX Auctions summary only for people who may open Clients and have the block on.
 * Anyone else gets "not started", so nothing renders and the API is never asked.
 */
export async function loadLaxAuctionsSlice(ctx: DashboardLoadContext): Promise<LaxAuctionsSlice> {
  const wanted =
    isWidgetAllowed(ctx.role, ctx.staffRoles, "lax-auctions") &&
    isDashboardWidgetVisible(ctx.widgets, "lax-auctions");
  if (!wanted || !ctx.sources.getLaxAuctionsSummary) return { status: "not-started" };
  try {
    return buildLaxAuctionsSlice(await ctx.sources.getLaxAuctionsSummary());
  } catch {
    recordDashboardSliceFailure({
      slice: "lax-auctions",
      profileId: ctx.profileId,
      retryable: true,
    });
    return LAX_AUCTIONS_UNAVAILABLE;
  }
}
