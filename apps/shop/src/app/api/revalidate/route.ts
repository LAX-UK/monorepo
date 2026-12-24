import { loadShopEnv } from "@/env";
import {
  MIN_REVALIDATE_SECRET_LENGTH,
  REVALIDATE_SECRET_HEADER,
  createRevalidateRateLimiter,
  parseRevalidateTags,
  secretMatches,
} from "@/lib/revalidate/revalidate-request";
import { revalidateShopCache } from "@/lib/revalidate/revalidate-shop-cache";
import { createServerClientIpResolver } from "@auction/http-headers/client-ip";
import { type NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const limiter = createRevalidateRateLimiter({ limit: 30, windowMs: 60_000 });

function respond(status: number, error?: string) {
  return error
    ? NextResponse.json({ error }, { status, headers: NO_STORE })
    : new NextResponse(null, { status, headers: NO_STORE });
}

/**
 * Called by shop-api after a staff catalogue write so the header menus' categories and artists
 * show at once instead of when the five-minute cache expires. The route is outside the page
 * middleware (`/api/` is skipped), so the shared secret is the only gate.
 */
const resolveCallerIp = createServerClientIpResolver();

export async function POST(request: NextRequest) {
  const expected = loadShopEnv().SHOP_REVALIDATE_SECRET;
  if (!expected) return respond(404);
  // Checked here so a bad value breaks this route only, not every page that reads the env.
  if (expected.length < MIN_REVALIDATE_SECRET_LENGTH) return respond(500, "misconfigured");

  const caller = resolveCallerIp(request.headers);
  if (!limiter.allow(caller)) return respond(429, "rate_limited");

  if (!secretMatches(request.headers.get(REVALIDATE_SECRET_HEADER), expected)) {
    return respond(401, "unauthorized");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(400, "invalid_body");
  }
  const tags = parseRevalidateTags(body);
  if (!tags) return respond(400, "invalid_tags");

  revalidateShopCache(tags);
  return respond(204);
}
