import "server-only";

import { isSafeNextPath } from "@/lib/auth/post-auth-destination";
import { resolvePublicOriginUrl } from "@/lib/bff/public-origin-url.server";
import { clearBidSessionCookie } from "@/lib/bff/session-cookie.server";
import { NextResponse } from "next/server";
import { markBidSilentGuestResult, markBidSilentQuiet } from "./cookies.server";

/**
 * Ends a silent sign-in with no session: the page the visitor asked for opens as a guest, and the
 * quiet period keeps the next page views from probing again. Every way a silent attempt can stop
 * short (no session at the provider, a refused callback, a budget) ends here, so a visitor's page
 * view never depends on the attempt.
 */
export function redirectSilentGuest(nextPath: string): NextResponse {
  const safePath = isSafeNextPath(nextPath) ? nextPath : "/home";
  const response = NextResponse.redirect(resolvePublicOriginUrl(safePath), 302);
  clearBidSessionCookie(response);
  markBidSilentQuiet(response);
  markBidSilentGuestResult(response);
  response.headers.set("cache-control", "no-store");
  return response;
}
