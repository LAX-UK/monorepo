import {
  buildRequestWithAuthEdgeHeader,
  buildStaleSessionRecoveryLoginUrl,
  getAuthPublicCookieRedirectUrl,
  isLoginRecoveryLanding,
  isStaleAuthEdgePublicLanding,
} from "@/lib/auth/auth-public-edge";
import { purgeStaleAuthCookies } from "@/lib/auth/purge-stale-auth-cookies";
import { applySilentSignInEdge } from "@/lib/auth/silent-sign-in/apply-silent-sign-in-edge";
import { applyPageSecurityHeaders, generateCspNonce } from "@/lib/http/security-headers";
import { isOrgModuleEnabled } from "@/lib/legal-entity/org-module-enabled";
import { legacyArchiveRedirect } from "@/lib/marketing/archive-redirect";
import { accountLinkRedirect } from "@/lib/navigation/account-link";
import { isAdminPath } from "@/lib/navigation/admin-path";
import { isClientAreaPath } from "@/lib/navigation/client-routes";
import { applyClientHintHeaders } from "@/lib/preferences/client-hint-headers";
import { seedDefaultThemeCookieIfNeeded } from "@/lib/preferences/seed-theme-cookie";
import { X_ROBOTS_TAG_NOINDEX, isIndexingAllowedForHost } from "@/lib/seo/is-indexing-allowed";
import { resolveRequestHostname } from "@/lib/seo/request-hostname";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Pass pathname + search to server components that redirect to sign-in and back: onboarding
 * auth/rollback redirects, and admin pages, which return staff to the page they were on.
 */
function applyRequestPathHeaders(request: NextRequest, reqHeaders: Headers): void {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/onboarding/") || isAdminPath(pathname) || isClientAreaPath(pathname)) {
    reqHeaders.set("x-pathname", pathname);
    reqHeaders.set("x-search", search);
  }
}

/** True when the URL is a post-stale-session landing page; we purge the cookies as we render it. */
function isStaleSessionLanding(url: URL): boolean {
  return isLoginRecoveryLanding(url);
}

/**
 * Unsubscribe links already in inboxes point at the page itself, and a mail app's one-click button
 * POSTs to them. Those POSTs go to the handler that unsubscribes; a GET still opens the page.
 */
function legacyOneClickRewrite(request: NextRequest): URL | null {
  if (request.method !== "POST" || request.nextUrl.pathname !== "/unsubscribe") return null;
  const target = request.nextUrl.clone();
  target.pathname = "/unsubscribe/one-click";
  return target;
}

export async function middleware(request: NextRequest) {
  const oneClick = legacyOneClickRewrite(request);
  if (oneClick) return NextResponse.rewrite(oneClick);

  // The old past-auctions archive is the Lots view of Results: a permanent move.
  const archiveTarget = legacyArchiveRedirect(request.nextUrl);
  if (archiveTarget) {
    return NextResponse.redirect(archiveTarget, 301);
  }

  const silentRedirect = applySilentSignInEdge(request);
  if (silentRedirect) {
    return silentRedirect;
  }

  const nonce = generateCspNonce();
  const cookieHeader = request.headers.get("cookie") ?? "";

  if (isStaleAuthEdgePublicLanding(request.nextUrl, cookieHeader)) {
    const recovery = buildStaleSessionRecoveryLoginUrl(request.nextUrl);
    const res = NextResponse.redirect(recovery, 307);
    purgeStaleAuthCookies(res);
    return res;
  }

  // A client-area link that names its account (`?account=`) opens through the switch hop.
  const accountLink = accountLinkRedirect(request.nextUrl);
  if (accountLink) {
    return NextResponse.redirect(new URL(accountLink, request.url), 307);
  }

  // Auth edge header tagging.
  const tagged = buildRequestWithAuthEdgeHeader(request);
  let baseResponse: ReturnType<typeof NextResponse.next> | ReturnType<typeof NextResponse.redirect>;

  if (tagged) {
    applyRequestPathHeaders(request, tagged.request.headers);
    const res = NextResponse.next(tagged);
    res.headers.set("x-nonce", nonce);
    baseResponse = res;
  } else {
    const redirectUrl = getAuthPublicCookieRedirectUrl(request.nextUrl, cookieHeader);
    if (redirectUrl) {
      return NextResponse.redirect(redirectUrl, 307);
    }

    const reqHeaders = new Headers(request.headers);
    reqHeaders.set("x-nonce", nonce);
    applyRequestPathHeaders(request, reqHeaders);
    baseResponse = NextResponse.next({ request: { headers: reqHeaders } });
  }

  if (isStaleSessionLanding(request.nextUrl)) {
    purgeStaleAuthCookies(baseResponse);
  }

  seedDefaultThemeCookieIfNeeded(request, baseResponse);

  const hostname = request.nextUrl.hostname;
  if (!isOrgModuleEnabled(hostname)) {
    const { pathname } = request.nextUrl;
    if (
      pathname === "/onboarding/organisation" ||
      pathname.startsWith("/onboarding/organisation/") ||
      pathname === "/organisations/invitations" ||
      pathname.startsWith("/organisations/invitations/") ||
      pathname === "/organisation" ||
      pathname.startsWith("/organisation/") ||
      pathname === "/team" ||
      pathname.startsWith("/team/")
    ) {
      return NextResponse.redirect(new URL("/organisations", request.url), 307);
    }
  }

  await applyPageSecurityHeaders(baseResponse.headers, nonce);

  applyClientHintHeaders(baseResponse);

  // Behind Cloudflare / DigitalOcean, `nextUrl.hostname` is the internal origin
  // host, so derive the public host from forwarded headers for the index gate.
  const publicHostname = resolveRequestHostname(request.headers, hostname);
  if (!isIndexingAllowedForHost(publicHostname)) {
    baseResponse.headers.set("X-Robots-Tag", X_ROBOTS_TAG_NOINDEX);
  }

  return baseResponse;
}

/** CSP + security headers on all HTML routes; excludes static assets, Sentry tunnel, QR redirects, and `/api/*` route handlers. */
export const config = {
  matcher: ["/((?!api|q/|sentry-tunnel|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
