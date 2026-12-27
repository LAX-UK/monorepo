import "server-only";

import { redirectSilentGuest } from "@/lib/auth/silent-sign-in/silent-guest-redirect.server";
import {
  type StoredAuthEntryIntent,
  authorizeParamsForEntry,
  pendingIntentForStorage,
  resolveHostedAuthEntry,
} from "@/lib/bff/auth-entry-intent.server";
import { isBackgroundNextAuthRequest } from "@/lib/bff/is-background-next-request";
import { buildAuthorizationUrl, createLoginProof } from "@/lib/bff/oidc.server";
import { resolvePublicOriginUrl } from "@/lib/bff/public-origin-url.server";
import { getBffRedis } from "@/lib/bff/redis.server";
import { readBidSessionId, setBidSessionCookie } from "@/lib/bff/session-cookie.server";
import { BidBffSessionStore } from "@/lib/bff/session-store.server";
import { bidVisitorSignIn } from "@/lib/bff/visitor-sign-in-limit.server";
import { THEME_COOKIE_NAME } from "@/lib/preferences/theme-cookie";
import type { OidcAuthorizePrompt } from "@auction/identity-rp";
import { type NextRequest, NextResponse } from "next/server";

export type StartBidAuthorizationInput = {
  request: NextRequest;
  nextPath?: string;
  entryIntent?: StoredAuthEntryIntent;
  prompt?: OidcAuthorizePrompt;
};

export async function startBidAuthorization(
  input: StartBidAuthorizationInput,
): Promise<NextResponse> {
  if (isBackgroundNextAuthRequest(input.request)) {
    return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
  }
  const entry = input.nextPath
    ? {
        ...resolveHostedAuthEntry(input.request.nextUrl.searchParams),
        nextPath: input.nextPath,
      }
    : resolveHostedAuthEntry(input.request.nextUrl.searchParams);
  // One visitor cannot start sign-ins without end: the issuer's budget is shared by everyone.
  const silent = input.prompt === "none";
  const decision = await bidVisitorSignIn.admitStart(
    input.request.headers,
    silent ? "silent" : "interactive",
  );
  if (!decision.allowed) {
    // A silent attempt is never worth a failed page view: the visitor browses as a guest. Pressing
    // "Sign in" gets a sign-in page that says to wait, not the browser's error page.
    if (silent) return redirectSilentGuest(entry.nextPath);
    const refused = NextResponse.redirect(
      resolvePublicOriginUrl(
        `/login?${new URLSearchParams({ error: "rate_limited", next: entry.nextPath })}`,
      ),
      302,
    );
    refused.headers.set("retry-after", String(decision.retryAfterSec));
    refused.headers.set("cache-control", "no-store");
    return refused;
  }
  const authorizeParams = input.prompt ? { prompt: input.prompt } : authorizeParamsForEntry(entry);
  const proof = createLoginProof();
  const storedIntent = input.entryIntent ?? pendingIntentForStorage(entry);
  const sessions = new BidBffSessionStore(getBffRedis());
  const existingId = readBidSessionId(input.request);
  const existing = existingId ? await sessions.read(existingId) : null;
  const replacesSessionId = existing?.kind === "authenticated" ? existingId : undefined;

  const pendingSession = {
    kind: "pending" as const,
    state: proof.state,
    nonce: proof.nonce,
    codeVerifier: proof.codeVerifier,
    nextPath: entry.nextPath,
    ...(entry.inviteToken ? { inviteToken: entry.inviteToken } : {}),
    ...(replacesSessionId ? { replacesSessionId } : {}),
  };
  const sessionId = await sessions.createPending(
    storedIntent ? { ...pendingSession, entryIntent: storedIntent } : pendingSession,
  );
  const response = NextResponse.redirect(
    buildAuthorizationUrl({
      ...proof,
      ...authorizeParams,
      theme: input.request.cookies.get(THEME_COOKIE_NAME)?.value ?? null,
    }),
    302,
  );
  setBidSessionCookie(response, sessionId, "login");
  response.headers.set("cache-control", "no-store");
  return response;
}
