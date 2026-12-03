import { SIGN_IN_KEPT_PARAM } from "@/lib/auth/auth-edge-policy";
import { isSafeNextPath } from "@/lib/auth/safe-next-path";
import {
  clearBidSilentSuppressed,
  markBidSilentNotice,
} from "@/lib/auth/silent-sign-in/cookies.server";
import { redirectSilentGuest } from "@/lib/auth/silent-sign-in/silent-guest-redirect.server";
import { exchangeAuthorizationCode, validateCallbackState } from "@/lib/bff/oidc.server";
import { setOnboardingInviteCookie } from "@/lib/bff/onboarding-invite-cookie.server";
import { resolvePublicOriginUrl } from "@/lib/bff/public-origin-url.server";
import { getBffRedis } from "@/lib/bff/redis.server";
import {
  clearBidSessionCookie,
  readBidSessionId,
  setBidSessionCookie,
} from "@/lib/bff/session-cookie.server";
import { BidBffSessionStore, type PendingBidSession } from "@/lib/bff/session-store.server";
import { bidVisitorSignIn } from "@/lib/bff/visitor-sign-in-limit.server";
import { RESTORE_MARKER_COOKIE } from "@/lib/legal-entity/restore-loop";
import { applySignInRestore } from "@/lib/legal-entity/sign-in-restore.server";
import { classifyAuthorizationError, classifySilentCallback } from "@auction/identity-rp";
import { type NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function loginErrorPath(
  error: string,
  pending: Pick<PendingBidSession, "nextPath" | "entryIntent">,
  restored: boolean,
  options: { signInKept?: boolean } = {},
): string {
  const q = new URLSearchParams({ error, next: pending.nextPath });
  if (restored) q.set("restored", "1");
  if (pending.entryIntent === "reauth") q.set("intent", "reauth");
  // The session cookie still belongs to the sign-in under way: keep the edge from replacing it.
  if (options.signInKept) q.set(SIGN_IN_KEPT_PARAM.name, SIGN_IN_KEPT_PARAM.value);
  return `/login?${q.toString()}`;
}

/** Where a silent check with no sign-in behind it lands: the callback's own safe `next`, or home. */
function silentGuestNextPath(request: NextRequest): string {
  const requested = request.nextUrl.searchParams.get("next");
  return requested && isSafeNextPath(requested) ? requested : "/";
}

async function buildLoginFailureResponse(
  sessions: BidBffSessionStore,
  loginPath: string,
  replacesSessionId: string | undefined,
): Promise<NextResponse> {
  const response = NextResponse.redirect(resolvePublicOriginUrl(loginPath), 302);
  if (replacesSessionId) {
    const restored = await sessions.read(replacesSessionId);
    if (restored?.kind === "authenticated") {
      setBidSessionCookie(response, replacesSessionId, "authenticated");
      return response;
    }
  }
  clearBidSessionCookie(response);
  return response;
}

export async function GET(request: NextRequest) {
  const id = readBidSessionId(request);
  const sessions = new BidBffSessionStore(getBffRedis());
  const pending = id ? await sessions.read(id) : null;
  const state = request.nextUrl.searchParams.get("state");
  const code = request.nextUrl.searchParams.get("code");
  const oauthError = request.nextUrl.searchParams.get("error");
  // Only a sign-in this browser started (its pending session) is ended by a failed callback, and
  // only when the callback carries that sign-in's state. A browser with no sign-in under way has
  // nothing to end.
  const hasPendingLogin = id !== undefined && pending?.kind === "pending";
  const stateMatchesPendingLogin =
    pending?.kind === "pending" && validateCallbackState(pending.state, state);
  const replacesSessionId = pending?.kind === "pending" ? pending.replacesSessionId : undefined;
  const pendingCtx: Pick<PendingBidSession, "nextPath" | "entryIntent"> =
    pending?.kind === "pending"
      ? {
          nextPath: pending.nextPath,
          ...(pending.entryIntent !== undefined ? { entryIntent: pending.entryIntent } : {}),
        }
      : { nextPath: "/home" };

  // A signed-in browser did not start this callback, and anyone can send it to this URL. It keeps
  // its session and goes on to where it was heading, not to a sign-in error.
  if (pending?.kind === "authenticated") {
    const stayingSignedIn = NextResponse.redirect(resolvePublicOriginUrl(pendingCtx.nextPath), 302);
    stayingSignedIn.headers.set("cache-control", "no-store");
    return stayingSignedIn;
  }

  // No sign-in under way here (another tab's silent check already used it, or it expired), and the
  // issuer answered a prompt=none request: that is a silent check stopping short, not a failed
  // sign-in, so the page opens as a guest rather than on the sign-in error page.
  if (pending?.kind !== "pending" && classifySilentCallback(oauthError).kind === "no_idp_session") {
    return redirectSilentGuest(silentGuestNextPath(request));
  }

  // The session this login would replace signed out while the login was in flight: drop the
  // callback, whatever it carries, and leave the browser signed out.
  if (id && replacesSessionId && (await sessions.isRevoked(replacesSessionId))) {
    await sessions.invalidate(id);
    if (pending?.kind === "pending" && pending.entryIntent === "silent") {
      return redirectSilentGuest(pending.nextPath);
    }
    const signedOut = NextResponse.redirect(
      resolvePublicOriginUrl(loginErrorPath("oidc_callback", pendingCtx, false)),
      302,
    );
    clearBidSessionCookie(signedOut);
    signedOut.headers.set("cache-control", "no-store");
    return signedOut;
  }

  // A callback without this browser's sign-in state was not sent for that sign-in: the sign-in
  // under way is not ended here.
  if (pending?.kind === "pending" && !stateMatchesPendingLogin) {
    // A silent check never sends the visitor to sign in: the page opens as a guest, as for any
    // silent check that stops short, and the quiet period stops the next views probing again.
    if (pending.entryIntent === "silent") return redirectSilentGuest(pending.nextPath);
    // An interactive sign-in keeps its session cookie; the flag keeps the edge from replacing it.
    const unmatched = NextResponse.redirect(
      resolvePublicOriginUrl(
        loginErrorPath("oidc_callback", pendingCtx, false, { signInKept: true }),
      ),
      302,
    );
    unmatched.headers.set("cache-control", "no-store");
    return unmatched;
  }

  if (pending?.kind === "pending" && pending.entryIntent === "silent") {
    const silentOutcome = classifySilentCallback(oauthError);
    if (silentOutcome.kind !== "success" || !code) {
      if (hasPendingLogin) await sessions.invalidate(id);
      return redirectSilentGuest(pending.nextPath);
    }
  }

  if (oauthError) {
    if (hasPendingLogin) await sessions.invalidate(id);
    const mapped =
      classifyAuthorizationError({
        error: oauthError,
        errorDescription: request.nextUrl.searchParams.get("error_description"),
      }) ?? "auth_failed";
    const restored = Boolean(replacesSessionId);
    return buildLoginFailureResponse(
      sessions,
      loginErrorPath(mapped, pendingCtx, restored),
      replacesSessionId,
    );
  }

  if (!id || pending?.kind !== "pending" || !stateMatchesPendingLogin || !code) {
    if (hasPendingLogin) await sessions.invalidate(id);
    const restored = Boolean(replacesSessionId);
    return buildLoginFailureResponse(
      sessions,
      loginErrorPath("oidc_callback", pendingCtx, restored),
      replacesSessionId,
    );
  }

  // A visitor whose code exchanges keep failing is stopped before the issuer is called, so the
  // budget the issuer keeps for every other person's sign-in is not spent on them.
  if (!(await bidVisitorSignIn.mayExchange(request.headers))) {
    await sessions.invalidate(id);
    if (pending.entryIntent === "silent") return redirectSilentGuest(pending.nextPath);
    return buildLoginFailureResponse(
      sessions,
      loginErrorPath("oidc_exchange", pendingCtx, Boolean(replacesSessionId)),
      replacesSessionId,
    );
  }

  try {
    const replacedSession =
      replacesSessionId && pending.entryIntent === "reauth"
        ? await sessions.read(replacesSessionId)
        : null;
    const authenticated = await exchangeAuthorizationCode({
      code,
      codeVerifier: pending.codeVerifier,
      nonce: pending.nonce,
      requireRecentAuthentication: pending.entryIntent === "reauth",
      maxAgeSeconds: 300,
    });
    if (
      pending.entryIntent === "reauth" &&
      replacedSession?.kind === "authenticated" &&
      replacedSession.subject !== authenticated.subject
    ) {
      await sessions.invalidate(id);
      return buildLoginFailureResponse(
        sessions,
        loginErrorPath("reauth_subject_mismatch", pendingCtx, true),
        replacesSessionId,
      );
    }
    const authenticatedId = await sessions.rotateAuthenticated(
      id,
      authenticated,
      replacesSessionId,
    );
    if (!authenticatedId) throw new Error("Login session rotation failed");
    if (replacesSessionId && replacesSessionId !== authenticatedId) {
      await sessions.invalidate(replacesSessionId);
    }
    const postLogin = new URL("/auth/post-login", resolvePublicOriginUrl("/"));
    postLogin.searchParams.set("next", pending.nextPath);
    postLogin.searchParams.set("auth_fresh", "1");
    if (pending.entryIntent) {
      postLogin.searchParams.set("entry_intent", pending.entryIntent);
    }
    const response = NextResponse.redirect(postLogin.toString(), 302);
    if (pending.inviteToken) {
      setOnboardingInviteCookie(response, pending.inviteToken);
    }
    clearBidSilentSuppressed(response);
    if (pending.entryIntent === "silent") {
      markBidSilentNotice(response);
    }
    setBidSessionCookie(response, authenticatedId, "authenticated");
    // A new session starts with no restore behind it: a marker left from before would make its
    // first restore read as one that did not take, and show the retry state instead of restoring.
    response.cookies.delete(RESTORE_MARKER_COOKIE);
    // The first page opens in the person's account; if the API cannot say, the layout restores it.
    // Never let this fail the sign-in: the session is already authenticated.
    try {
      await applySignInRestore(response, { sessionId: authenticatedId, request });
    } catch (error) {
      console.warn("Sign-in account restore failed; the first page restores the account", error);
    }
    response.headers.set("cache-control", "no-store");
    return response;
  } catch (error) {
    await bidVisitorSignIn.recordFailedExchange(request.headers, error);
    await sessions.invalidate(id);
    if (pending.entryIntent === "silent") {
      return redirectSilentGuest(pending.nextPath);
    }
    const restored = Boolean(replacesSessionId);
    return buildLoginFailureResponse(
      sessions,
      loginErrorPath("oidc_exchange", pendingCtx, restored),
      replacesSessionId,
    );
  }
}
