import { randomBytes } from "node:crypto";
import { safeReturnTo } from "@/lib/safe-return-to";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  SHOP_ADMIN_CSRF_COOKIE,
  SHOP_ADMIN_LOGIN_ATTEMPT_COOKIE,
  SHOP_ADMIN_LOGIN_COOKIE,
  SHOP_ADMIN_LOGIN_RETRY_COOKIE,
  shopAdminSessionCookie,
} from "../../../../lib/session-cookie";
import { resolveStaffOAuthCallback } from "../../../../server/application/handle-staff-oauth-callback";
import { getShopAdminContainer } from "../../../../server/container";
import { classifyStaffLoginFailure } from "../../../../server/domain/staff-login-failure";

function loginRedirect(publicOrigin: string, error: string, returnTo?: string): URL {
  const target = new URL(`/login?error=${encodeURIComponent(error)}`, publicOrigin);
  if (returnTo) target.searchParams.set("returnTo", safeReturnTo(returnTo));
  return target;
}

function clearLoginAttemptCookies(cookieStore: Awaited<ReturnType<typeof cookies>>): void {
  cookieStore.delete(SHOP_ADMIN_LOGIN_COOKIE);
  cookieStore.delete(SHOP_ADMIN_LOGIN_RETRY_COOKIE);
}

export async function GET(request: Request): Promise<Response> {
  const container = getShopAdminContainer();
  const publicOrigin = container.config.publicOrigin;
  const secure = container.config.NODE_ENV === "production";
  const url = new URL(request.url);
  const cookieStore = await cookies();

  const outcome = resolveStaffOAuthCallback(
    {
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
      oauthError: url.searchParams.get("error"),
      errorDescription: url.searchParams.get("error_description"),
    },
    {
      pendingRaw: cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)?.value,
      hadLoginRetry: Boolean(cookieStore.get(SHOP_ADMIN_LOGIN_RETRY_COOKIE)?.value),
    },
  );

  if (outcome.kind === "login_error") {
    console.error("[shop-admin.oauth.callback]", outcome.log);
    clearLoginAttemptCookies(cookieStore);
    return NextResponse.redirect(loginRedirect(publicOrigin, outcome.reason));
  }

  if (outcome.kind === "missing_code") {
    return NextResponse.redirect(loginRedirect(publicOrigin, "missing_code"));
  }

  if (outcome.kind === "invalid_state") {
    clearLoginAttemptCookies(cookieStore);
    return NextResponse.redirect(loginRedirect(publicOrigin, "invalid_state"));
  }

  if (outcome.kind === "retry_login") {
    cookieStore.set(SHOP_ADMIN_LOGIN_RETRY_COOKIE, "1", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
    return NextResponse.redirect(new URL("/api/auth/login?returnTo=/", publicOrigin));
  }

  if (outcome.kind === "missing_pending") {
    return NextResponse.redirect(loginRedirect(publicOrigin, "missing_pending"));
  }

  const reauth = outcome.pending.reauthRequestedAt !== undefined;
  const previousSessionId = cookieStore.get(shopAdminSessionCookie(container.config))?.value;
  try {
    const result = await container.completeStaffLogin({
      config: container.config,
      pending: outcome.pending,
      receivedState: outcome.receivedState,
      code: outcome.code,
      sessions: container.sessions,
    });
    cookieStore.delete(SHOP_ADMIN_LOGIN_COOKIE);
    cookieStore.delete(SHOP_ADMIN_LOGIN_RETRY_COOKIE);
    if (reauth && previousSessionId && previousSessionId !== result.sessionId) {
      // The fresh sign-in replaces the session it confirmed; the old one is not left to linger.
      await container.sessions.delete(previousSessionId).catch(() => undefined);
    }
    cookieStore.set(shopAdminSessionCookie(container.config), result.sessionId, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: container.config.sessionTtlSeconds,
    });
    const csrf = randomBytes(24).toString("base64url");
    cookieStore.set(SHOP_ADMIN_CSRF_COOKIE, csrf, {
      httpOnly: false,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: container.config.sessionTtlSeconds,
    });
    cookieStore.set(SHOP_ADMIN_LOGIN_ATTEMPT_COOKIE, "1", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
    const destination = safeReturnTo(result.returnTo);
    return NextResponse.redirect(new URL(destination, publicOrigin));
  } catch (error) {
    const code = classifyStaffLoginFailure(error);
    console.error("[shop-admin.oauth.callback] staff login failed", {
      code,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    cookieStore.delete(SHOP_ADMIN_LOGIN_COOKIE);
    // A stale step-up sign-in keeps the session it was confirming; the page offers to sign out
    // and back in, then return to where the person was.
    return NextResponse.redirect(
      loginRedirect(
        publicOrigin,
        code,
        code === "reauth_not_fresh" ? outcome.pending.returnTo : undefined,
      ),
    );
  }
}
