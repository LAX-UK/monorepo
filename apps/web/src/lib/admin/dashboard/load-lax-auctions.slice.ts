import { isWidgetAllowed } from "@/lib/admin/dashboard-access";
import { isDashboardWidgetVisible } from "@/lib/admin/dashboard-widgets.vm";
import type { DashboardLoadContext } from "@/lib/admin/dashboard/dashboard-load-context";
import { recordDashboardSliceFailure } from "@/lib/admin/dashboard/dashboard-telemetry";
import {
  LAX_AUCTIONS_OFF,
  LAX_AUCTIONS_UNAVAILABLE,
  type LaxAuctionsSlice,
  buildLaxAuctionsSlice,
} from "@/lib/admin/dashboard/lax-auctions.slice";

/**
 * Reads the LAX Auctions summary only for people who may open Clients and have the block on.
 * Anyone else gets "off", so nothing renders and the API is never asked. The block is absent from
 * `widgets` when the viewer may not have it or recording has not started.
 */
export async function loadLaxAuctionsSlice(ctx: DashboardLoadContext): Promise<LaxAuctionsSlice> {
  const wanted =
    ctx.widgets.some((widget) => widget.id === "lax-auctions") &&
    isWidgetAllowed(ctx.role, ctx.staffRoles, "lax-auctions") &&
    isDashboardWidgetVisible(ctx.widgets, "lax-auctions");
  if (!wanted || !ctx.sources.getLaxAuctionsSummary) return LAX_AUCTIONS_OFF;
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
