import { DashboardFetchError } from "@/lib/dashboard/dashboard-fetch-errors";
import { getServerDataContainer } from "@/lib/data/container.server";
import { forYouLimiter } from "@/lib/home-sections/for-you-rate-limit";
import { loadForYouRow } from "@/lib/home-sections/for-you.server";
import { NextResponse } from "next/server";

const PRIVATE = { "Cache-Control": "private, no-store" };
const NOT_ELIGIBLE: ReadonlySet<number> = new Set([403, 404]);

/**
 * The home page's "For you" row for the signed-in buyer, loaded after the cached page so the
 * page itself stays public (`revalidate = 60`). Only the caller's own interests are read, from
 * their own session. `data` is `null` when there is nothing to show.
 */
export async function GET() {
  const c = await getServerDataContainer();
  const user = await c.session.getCurrent();
  if (!user)
    return NextResponse.json({ error: "unauthenticated" }, { status: 401, headers: PRIVATE });
  if (!forYouLimiter.consume(user.id)) {
    return NextResponse.json(
      { error: "rate_limited" },
      { status: 429, headers: { ...PRIVATE, "Retry-After": "60" } },
    );
  }
  try {
    return NextResponse.json({ data: await loadForYouRow() }, { headers: PRIVATE });
  } catch (error) {
    // An account that cannot have interests (staff, seller) has no row; that is not a fault to log.
    if (error instanceof DashboardFetchError && NOT_ELIGIBLE.has(error.detail.status)) {
      return NextResponse.json({ data: null }, { headers: PRIVATE });
    }
    // Interests are a convenience: any failure (not eligible, API down) leaves the page as a visitor's.
    console.error("[for-you] row load failed", error);
    return NextResponse.json({ data: null }, { headers: PRIVATE });
  }
}
