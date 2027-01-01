import {
  ACCOUNT_STEP_UP_REASON_PARAM,
  type AccountStepUpReason,
  HOSTED_SIGN_IN_REASON_PARAM,
  HOSTED_THEME_PARAM,
  type HostedContext,
  type HostedSignInReason,
  REGISTERED_OIDC_CLIENTS,
  REGISTERED_OIDC_CLIENT_IDS,
  type RegisteredOidcClientId,
  parseAccountStepUpReason,
  parseHostedContext,
  parseHostedSignInReason,
  parseHostedThemeHint,
} from "@auction/identity-contracts";

export { type HostedContext, parseHostedContext };

/** Set by a product that knows why the person is here (selling); read only to word the page. */
const HOSTED_CONTEXT_QUERY = "hosted_context";
const AUTHORIZE_PATH = "/api/auth/oauth2/authorize";

export const ALLOWED_OIDC_AUTHORIZE_QUERY_PARAMS = [
  "response_type",
  "client_id",
  "redirect_uri",
  "scope",
  "state",
  "nonce",
  "code_challenge",
  "code_challenge_method",
  "prompt",
  "max_age",
  "acr_values",
  "login_hint",
  HOSTED_CONTEXT_QUERY,
  ACCOUNT_STEP_UP_REASON_PARAM,
] as const;

/** Copy OIDC authorize query params onto a hosted MFA/setup URL so authorize can resume. */
export function appendOidcAuthorizeParams(
  target: URL,
  source: URLSearchParams,
  options?: { ensureClientId?: string },
): void {
  if (options?.ensureClientId) {
    target.searchParams.set("client_id", options.ensureClientId);
  }
  for (const key of ALLOWED_OIDC_AUTHORIZE_QUERY_PARAMS) {
    const value = source.get(key);
    if (value) target.searchParams.set(key, value);
  }
  carryListedHints(target.searchParams, source);
}

/**
 * The product's wording hints travel on with the request only as listed words: the theme as
 * "light" or "dark", and why the person has to sign in again. Anything else is dropped.
 */
function carryListedHints(target: URLSearchParams, source: URLSearchParams): void {
  const theme = parseHostedThemeHint(source.get(HOSTED_THEME_PARAM));
  if (theme) target.set(HOSTED_THEME_PARAM, theme);
  const reason = parseHostedSignInReason(source.get(HOSTED_SIGN_IN_REASON_PARAM));
  if (reason) target.set(HOSTED_SIGN_IN_REASON_PARAM, reason);
}

export type HostedAuthProduct = "shop" | "art" | "bid" | "shop-admin" | "account" | "unknown";
export type HostedAuthAudience = "customer" | "staff";

export type HostedAuthFlow = {
  clientId: RegisteredOidcClientId | null;
  product: HostedAuthProduct;
  audience: HostedAuthAudience;
  continuationQuery: string;
  authorizeResumePath: string | null;
  loginPath: string;
  allowedRedirectOrigins: string[];
  /** The email a product already knows (OIDC `login_hint`), to prefill sign-in and sign-up. */
  loginHint: string | null;
  context: HostedContext | null;
  /**
   * lax account asked for a fresh sign-in (`prompt=login`) before a sensitive change, so the page
   * says "Confirm it's you" instead of starting a new sign-in.
   */
  reauth: boolean;
  /**
   * Why Account asked, from its fixed list, so the page can say what the sign-in is for. Null when
   * none was given or the word is not on the list: the page then says it in general terms.
   */
  reauthReason: AccountStepUpReason | null;
  /**
   * Why the person has to sign in again, from a fixed list and only on an authorize request that
   * can resume. Never set on a re-check, which words itself.
   */
  signInReason: HostedSignInReason | null;
};

/** Only a plausible email is used as a hint; anything else is ignored. */
export function parseLoginHint(value: string | null): string | null {
  const hint = value?.trim() ?? "";
  return hint.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint) ? hint : null;
}

function productForClient(clientId: RegisteredOidcClientId): HostedAuthProduct {
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_SHOP_ADMIN) return "shop-admin";
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_SHOP_WEB) return "shop";
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_ART_WEB) return "art";
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_BID_WEB) return "bid";
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB) return "account";
  return "unknown";
}

function audienceForClient(clientId: RegisteredOidcClientId): HostedAuthAudience {
  if (clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_SHOP_ADMIN) return "staff";
  return "customer";
}

function uniqueOrigins(uris: readonly string[]): string[] {
  const origins = new Set<string>();
  for (const uri of uris) {
    try {
      origins.add(new URL(uri).origin);
    } catch {
      // skip malformed registry entries
    }
  }
  return [...origins];
}

function emptyFlow(): HostedAuthFlow {
  return {
    clientId: null,
    product: "unknown",
    audience: "customer",
    continuationQuery: "",
    authorizeResumePath: null,
    loginPath: "/login",
    allowedRedirectOrigins: [],
    loginHint: null,
    context: null,
    reauth: false,
    reauthReason: null,
    signInReason: null,
  };
}

/**
 * `loginPrompt` is the authorize request the OIDC provider kept in its signed `oidc_login_prompt`
 * cookie, already verified by the caller. When the browser holds a session, the provider sends it
 * to the sign-in page with only `client_id`, `code` and `state`, so a fresh sign-in Account asked
 * for is known only from that cookie. It counts only for the same client and `state` as this URL.
 */
export function parseHostedAuthFlow(
  searchParams: URLSearchParams,
  loginPrompt: URLSearchParams | null = null,
): HostedAuthFlow {
  const rawClientId = searchParams.get("client_id");
  if (!rawClientId || !(rawClientId in REGISTERED_OIDC_CLIENTS)) {
    return emptyFlow();
  }
  const clientId = rawClientId as RegisteredOidcClientId;
  const registered = REGISTERED_OIDC_CLIENTS[clientId];
  const product = productForClient(clientId);
  const allowedRedirectOrigins = uniqueOrigins(registered.redirectUris);

  const responseType = searchParams.get("response_type");
  const redirectUri = searchParams.get("redirect_uri");
  const codeChallenge = searchParams.get("code_challenge");
  const codeChallengeMethod = (searchParams.get("code_challenge_method") ?? "").toLowerCase();
  const state = searchParams.get("state");
  const redirectOk = Boolean(redirectUri && registered.redirectUris.includes(redirectUri));
  const pkceOk =
    !registered.pkceRequired || (Boolean(codeChallenge) && codeChallengeMethod === "s256");
  const canResume = responseType === "code" && redirectOk && pkceOk && Boolean(state);

  const continuation = new URLSearchParams();
  continuation.set("client_id", clientId);
  if (canResume) {
    for (const key of ALLOWED_OIDC_AUTHORIZE_QUERY_PARAMS) {
      const value = searchParams.get(key);
      if (value) continuation.set(key, value);
    }
    carryListedHints(continuation, searchParams);
  }

  const continuationQuery = continuation.toString();
  const productHintQuery = `client_id=${encodeURIComponent(clientId)}`;
  const reauthRequest = requestsReauth(searchParams, canResume, product)
    ? searchParams
    : promptedReauth(loginPrompt, clientId, searchParams.get("state"));
  const reauth = reauthRequest !== null;
  return {
    clientId,
    product,
    audience: audienceForClient(clientId),
    continuationQuery,
    authorizeResumePath: canResume ? `${AUTHORIZE_PATH}?${continuationQuery}` : null,
    loginPath: `/login?${productHintQuery}`,
    allowedRedirectOrigins,
    loginHint: parseLoginHint(searchParams.get("login_hint")),
    context: trustedHostedContext(clientId, canResume, searchParams.get(HOSTED_CONTEXT_QUERY)),
    reauth,
    reauthReason: reauth
      ? parseAccountStepUpReason(reauthRequest.get(ACCOUNT_STEP_UP_REASON_PARAM))
      : null,
    signInReason:
      canResume && !reauth
        ? parseHostedSignInReason(searchParams.get(HOSTED_SIGN_IN_REASON_PARAM))
        : null,
  };
}

/**
 * Selling and lax auctions are read only for a real Bid sign-in: the registered Bid client with an authorize request
 * that can resume (a registered redirect URI, PKCE and state). Anything else, and any word other
 * than a listed one, leaves the page without a context line.
 */
function trustedHostedContext(
  clientId: RegisteredOidcClientId,
  canResume: boolean,
  value: string | null,
): HostedContext | null {
  if (!canResume || clientId !== REGISTERED_OIDC_CLIENT_IDS.LAX_BID_WEB) return null;
  return parseHostedContext(value);
}

function requestsReauth(
  searchParams: URLSearchParams,
  canResume: boolean,
  product: HostedAuthProduct,
): boolean {
  return (
    canResume && product === "account" && promptTokens(searchParams.get("prompt")).includes("login")
  );
}

/** The provider's kept authorize request, when it is Account's own re-check for this redirect. */
function promptedReauth(
  loginPrompt: URLSearchParams | null,
  clientId: RegisteredOidcClientId,
  state: string | null,
): URLSearchParams | null {
  if (!loginPrompt || !state) return null;
  if (loginPrompt.get("client_id") !== clientId || loginPrompt.get("state") !== state) return null;
  return parseHostedAuthFlow(loginPrompt).reauth ? loginPrompt : null;
}

export function continuationHref(path: string, flow: HostedAuthFlow): string {
  if (!flow.continuationQuery) return path;
  return `${path}?${flow.continuationQuery}`;
}

/**
 * The link between sign-in and sign-up. A page that shows a trusted context (lax auctions) keeps
 * the whole request on this link, so the next page still knows why the person is there; any other
 * page carries only the client hint, exactly as every auxiliary link does.
 */
export function accountSwitchHref(path: string, flow: HostedAuthFlow): string {
  return flow.context ? continuationHref(path, flow) : productHintHref(path, flow);
}

/** Auxiliary hosted links may carry only the registered client hint. */
export function productHintHref(path: string, flow: HostedAuthFlow): string {
  if (!flow.clientId) return path;
  return `${path}?client_id=${encodeURIComponent(flow.clientId)}`;
}

const HOSTED_CHROME_SIGN_UP = "sign-up";

function promptTokens(prompt: string | null): string[] {
  if (!prompt) return [];
  return prompt
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** True when OIDC Prompt Create 1.0 requests hosted sign-up chrome. */
export function hostedSignUpRequested(searchParams: URLSearchParams): boolean {
  if (searchParams.get("hosted_chrome") === HOSTED_CHROME_SIGN_UP) return true;
  return promptTokens(searchParams.get("prompt")).includes("create");
}

/**
 * Better Auth rejects unknown prompt values once a session exists. Strip `create`
 * before authorize handling and carry sign-up intent via `hosted_chrome`.
 */
export function normalizeAuthorizePromptForCreate(url: URL): URL | null {
  const prompt = url.searchParams.get("prompt");
  const tokens = promptTokens(prompt);
  if (!tokens.includes("create")) return null;
  const normalized = new URL(url.toString());
  const remaining = tokens.filter((token) => token !== "create");
  if (remaining.length === 0) normalized.searchParams.delete("prompt");
  else normalized.searchParams.set("prompt", remaining.join(" "));
  normalized.searchParams.set("hosted_chrome", HOSTED_CHROME_SIGN_UP);
  return normalized;
}
