import {
  ACCOUNT_STEP_UP_MAX_AGE_SECONDS,
  type AccountStepUpReason,
  type HostedSignInReason,
} from "@auction/identity-contracts";
import { buildAuthorizeUrl, generateOAuthLoginParams } from "@auction/identity-rp";
import type { LaxAccountConfig } from "../config";

export type PendingAccountLogin = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  /** Set when the person was sent here to prove it is still them; see completeAccountLogin. */
  reauth?: boolean;
  /**
   * The person who asked to prove it (the subject of the Account session that sent them). Only
   * that same person's sign-in may complete the step-up.
   */
  reauthSubject?: string;
};

/** Reads the opened pending-login cookie payload; null when it is missing or malformed. */
export function readPendingLogin(raw: string | undefined): PendingAccountLogin | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingAccountLogin> | null;
    if (!parsed || typeof parsed.state !== "string" || !parsed.state) return null;
    return parsed as PendingAccountLogin;
  } catch {
    return null;
  }
}

export function startAccountLogin(input: {
  config: LaxAccountConfig;
  returnTo: string;
  /**
   * Forces a fresh sign-in, so the new ID token's `auth_time` is recent, and names the person
   * who must be the one signing in again. A passkey sign-in names no email, so the subject that
   * comes back is the only way to tell the right person from another one. `reason` is passed to
   * the sign-in page so it can say what the confirmation is for; it changes wording only.
   */
  reauth?: { subject: string; reason?: AccountStepUpReason };
  /** Why the person has to sign in again, so the sign-in page can say so; wording only. */
  signInReason?: HostedSignInReason;
}): { authorizeUrl: URL; pending: PendingAccountLogin } {
  const params = generateOAuthLoginParams();
  const redirectUri = `${input.config.publicOrigin}/api/auth/callback`;
  const href = buildAuthorizeUrl({
    authorizationEndpoint: new URL(
      "/api/auth/oauth2/authorize",
      input.config.oidcIssuer,
    ).toString(),
    clientId: input.config.oidcClientId,
    redirectUri,
    scopes: ["openid", "profile", "email", "offline_access", "phone"],
    state: params.state,
    nonce: params.nonce,
    codeChallenge: params.codeChallenge,
    ...(input.reauth ? { prompt: "login", maxAge: ACCOUNT_STEP_UP_MAX_AGE_SECONDS } : {}),
    ...(input.reauth?.reason ? { reauthReason: input.reauth.reason } : {}),
    ...(input.signInReason ? { signInReason: input.signInReason } : {}),
  });
  return {
    authorizeUrl: new URL(href),
    pending: {
      state: params.state,
      nonce: params.nonce,
      codeVerifier: params.codeVerifier,
      returnTo: input.returnTo,
      ...(input.reauth ? { reauth: true, reauthSubject: input.reauth.subject } : {}),
    },
  };
}
