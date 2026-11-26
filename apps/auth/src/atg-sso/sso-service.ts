import { resolveAuctionsSignInIdentity } from "@auction/validators";
import { AUCTIONS_SIGN_IN_WEB_PATH, type AtgSsoConfig } from "./config.js";
import { signHs256Jwt } from "./hs256-jwt.js";
import { buildAtgSsoClaims } from "./sso-claims.js";
import { authoriseQuery, isAllowedReturnUrl, parseAuthoriseParams } from "./sso-params.js";
import type { SsoAccountReader, SsoSessionReader, SsoSessionTerminator } from "./sso-ports.js";

/** Why a request was refused; logged, never shown with detail to the browser. */
export type SsoRejection = "tenant" | "redirect_url" | "return_url";

/** What happened, for logs and metrics. Never carries the token. */
export type AuthoriseStep = "sign_in_required" | "suspended" | "details_required" | "token_issued";

export type AuthoriseOutcome =
  | { kind: "rejected"; reason: SsoRejection }
  | { kind: "redirect"; location: string; step: AuthoriseStep; userId?: string };

export type LogoutOutcome =
  | { kind: "rejected"; reason: "redirect_url" }
  | { kind: "redirect"; location: string; setCookies: string[] };

export type AtgSsoServiceDeps = {
  config: AtgSsoConfig;
  sessions: SsoSessionReader & SsoSessionTerminator;
  accounts: SsoAccountReader;
  now?: () => number;
};

export type AtgSsoService = {
  authorise(query: Record<string, string | undefined>, headers: Headers): Promise<AuthoriseOutcome>;
  logout(query: Record<string, string | undefined>, headers: Headers): Promise<LogoutOutcome>;
};

/**
 * Signs a LAX user in to the white-label auction site: checks the request, then either sends the
 * person to sign in, to complete their details, or on to the platform with a signed token.
 */
export function createAtgSsoService(deps: AtgSsoServiceDeps): AtgSsoService {
  const { config, sessions, accounts } = deps;
  const now = deps.now ?? Date.now;

  const webUrl = (path: string) => `${config.webOrigin}${path}`;

  return {
    async authorise(query, headers) {
      const parsed = parseAuthoriseParams(query, config);
      if (!parsed.ok) return { kind: "rejected", reason: parsed.reason };
      const { params } = parsed;
      const continuePath = `${AUCTIONS_SIGN_IN_WEB_PATH}?${authoriseQuery(params)}`;

      const userId = await sessions.currentUserId(headers);
      const account = userId ? await accounts.findById(userId) : null;
      if (!account) {
        return {
          kind: "redirect",
          step: "sign_in_required",
          location: webUrl(`/login?${new URLSearchParams({ next: continuePath }).toString()}`),
        };
      }
      if (account.suspended) {
        return {
          kind: "redirect",
          step: "suspended",
          userId: account.id,
          location: webUrl("/account-suspended"),
        };
      }

      const resolved = resolveAuctionsSignInIdentity(account);
      if (!resolved.ok || account.deletionRequested) {
        return {
          kind: "redirect",
          step: "details_required",
          userId: account.id,
          location: webUrl(continuePath),
        };
      }

      const jwt = signHs256Jwt(
        buildAtgSsoClaims(resolved.identity, config, now()),
        config.signingKey,
      );
      const target = new URL("signin-sso", ensureTrailingSlash(config.identityUrl));
      target.search = new URLSearchParams({
        jwt,
        tenantId: params.tenantId,
        redirectUrl: params.redirectUrl,
        returnUrl: params.returnUrl,
      }).toString();
      return {
        kind: "redirect",
        step: "token_issued",
        userId: account.id,
        location: target.toString(),
      };
    },

    async logout(query, headers) {
      const redirectUrl = query.redirectUrl;
      if (!redirectUrl || !isAllowedLogoutUrl(redirectUrl, config)) {
        return { kind: "rejected", reason: "redirect_url" };
      }
      const setCookies = await sessions.signOut(headers);
      return { kind: "redirect", location: redirectUrl, setCookies };
    },
  };
}

function ensureTrailingSlash(url: URL): URL {
  const copy = new URL(url.toString());
  if (!copy.pathname.endsWith("/")) copy.pathname = `${copy.pathname}/`;
  copy.search = "";
  copy.hash = "";
  return copy;
}

/** Sign-out may return to the white-label site or the platform's identity host. */
function isAllowedLogoutUrl(raw: string, config: AtgSsoConfig): boolean {
  if (isAllowedReturnUrl(raw, config)) return true;
  try {
    const url = new URL(raw);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      url.host === config.identityUrl.host
    );
  } catch {
    return false;
  }
}
