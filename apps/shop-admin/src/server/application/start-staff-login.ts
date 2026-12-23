import {
  type OidcAuthorizePrompt,
  buildAuthorizeUrl,
  generateOAuthLoginParams,
} from "@auction/identity-rp";
import type { ShopAdminConfig } from "../config";

export type PendingStaffLogin = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  /**
   * Set when this sign-in confirms it is the person before a step-up action: when it was asked
   * for, in epoch seconds. The callback then accepts only a sign-in made after this moment.
   */
  reauthRequestedAt?: number;
};

export function startStaffLogin(input: {
  config: ShopAdminConfig;
  returnTo: string;
  prompt?: OidcAuthorizePrompt;
  /**
   * A fresh sign-in to confirm it is the person (step-up). Asks Identity for `prompt=login` and
   * `max_age=0`, so a live Identity session cannot answer silently with its old sign-in time.
   */
  reauth?: boolean;
  nowMs?: number;
}): { authorizeUrl: URL; pending: PendingStaffLogin } {
  const params = generateOAuthLoginParams();
  const redirectUri = `${input.config.publicOrigin}/api/auth/callback`;
  const prompt = input.reauth ? "login" : input.prompt;
  const href = buildAuthorizeUrl({
    authorizationEndpoint: new URL(
      "/api/auth/oauth2/authorize",
      input.config.oidcIssuer,
    ).toString(),
    clientId: input.config.oidcClientId,
    redirectUri,
    scopes: ["openid", "profile", "email", "offline_access", "shop.admin"],
    state: params.state,
    nonce: params.nonce,
    codeChallenge: params.codeChallenge,
    ...(prompt ? { prompt } : {}),
    ...(input.reauth ? { maxAge: 0 } : {}),
  });
  return {
    authorizeUrl: new URL(href),
    pending: {
      state: params.state,
      nonce: params.nonce,
      codeVerifier: params.codeVerifier,
      returnTo: input.returnTo,
      ...(input.reauth
        ? { reauthRequestedAt: Math.floor((input.nowMs ?? Date.now()) / 1000) }
        : {}),
    },
  };
}
