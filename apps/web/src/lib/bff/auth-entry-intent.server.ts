import "server-only";

import { isSafeNextPath } from "@/lib/auth/post-auth-destination";
import {
  HOSTED_SIGN_IN_REASON_PARAM,
  type HostedContext,
  type HostedSignInReason,
  parseHostedSignInReason,
} from "@auction/identity-contracts";
import { AUCTIONS_SIGN_IN_BID_PATH } from "@auction/identity-contracts/auctions-sign-in";
import type { OidcAuthorizePrompt } from "@auction/identity-rp";

/** Stored on the pending BFF session for analytics / post-login handoff. */
export type StoredAuthEntryIntent = "signup" | "reauth" | "sell" | "silent";

export type HostedAuthEntry = {
  screen: "login" | "signup";
  funnel: "sell" | null;
  reauth: boolean;
  nextPath: string;
  inviteToken?: string;
  forceLoginPrompt: boolean;
  /** Why the person has to sign in again; a word from the fixed list only. */
  signInReason?: HostedSignInReason;
};

export type AuthorizePromptParams = {
  prompt?: OidcAuthorizePrompt;
  /** Tells the hosted page why the person is here, so it can say so. */
  hostedContext?: HostedContext;
  /** Tells the hosted page why the person has to sign in again. */
  signInReason?: HostedSignInReason;
};

export function resolveHostedAuthEntry(searchParams: URLSearchParams): HostedAuthEntry {
  const requestedNext = searchParams.get("next");
  const nextPath = requestedNext && isSafeNextPath(requestedNext) ? requestedNext : "/home";
  const rawIntent = searchParams.get("intent")?.trim();
  const reauth = rawIntent === "reauth";
  const funnel: HostedAuthEntry["funnel"] = rawIntent === "sell" ? "sell" : null;
  const screen: HostedAuthEntry["screen"] =
    rawIntent === "signup" || rawIntent === "register" || funnel === "sell" ? "signup" : "login";
  const inviteRaw = searchParams.get("invite")?.trim();
  const inviteToken = inviteRaw && inviteRaw.length >= 16 ? inviteRaw : undefined;
  const forceLoginPrompt = searchParams.get("switch") === "1" || reauth;
  const signInReason = parseHostedSignInReason(searchParams.get(HOSTED_SIGN_IN_REASON_PARAM));
  return {
    screen,
    funnel,
    reauth,
    nextPath,
    forceLoginPrompt,
    ...(inviteToken ? { inviteToken } : {}),
    ...(signInReason ? { signInReason } : {}),
  };
}

/**
 * Someone sent here by LAX Auctions comes back to its sign-in page after signing in, so the
 * return path tells the hosted page where they are headed. Selling names itself with its intent.
 */
function hostedContextFor(entry: HostedAuthEntry): HostedContext | undefined {
  if (entry.funnel === "sell") return "sell";
  const [path] = entry.nextPath.split("?");
  return path === AUCTIONS_SIGN_IN_BID_PATH ? "auctions" : undefined;
}

export function authorizeParamsForEntry(entry: HostedAuthEntry): AuthorizePromptParams {
  const hostedContext = hostedContextFor(entry);
  const context = hostedContext ? { hostedContext } : {};
  if (entry.reauth || entry.forceLoginPrompt) return { prompt: "login", ...context };
  if (entry.screen === "signup") return { prompt: "create", ...context };
  return { ...context, ...(entry.signInReason ? { signInReason: entry.signInReason } : {}) };
}

export function pendingIntentForStorage(entry: HostedAuthEntry): StoredAuthEntryIntent | undefined {
  if (entry.reauth) return "reauth";
  if (entry.funnel === "sell") return "sell";
  if (entry.screen === "signup") return "signup";
  return undefined;
}
