import { resolveAuctionsSignInIdentity } from "@auction/validators";
import { AUCTIONS_SIGN_IN_WEB_PATH, type AtgSsoConfig } from "./config.js";
import { signHs256Jwt } from "./hs256-jwt.js";
import { buildAtgSsoClaims } from "./sso-claims.js";
import { authoriseQuery, parseAllowedLogoutUrl, parseAuthoriseParams } from "./sso-params.js";
import type { SsoAccountReader, SsoSessionReader, SsoSessionTerminator } from "./sso-ports.js";

/** Why a request was refused; logged, never shown with detail to the browser. */
export type SsoRejection = "tenant" | "redirect_url" | "return_url";

/** What happened, for logs and metrics. Never carries the token. */
export type AuthoriseStep =
  | "sign_in_required"
  | "suspended"
  | "staff_not_allowed"
  | "email_unverified"
  | "details_required"
  | "token_issued";

export type AuthoriseOutcome =
  | { kind: "rejected"; reason: SsoRejection }
  | {
      kind: "redirect";
      location: string;
      step: AuthoriseStep;
      userId?: string;
      /** Set-Cookie values to send with the redirect. */
      setCookies?: string[];
    };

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
        // The API still trusts its 5-minute session cache, so a revoked session would be bounced
        // from sign-in straight back here. Clearing the session cookies ends that loop.
        return {
          kind: "redirect",
          step: "sign_in_required",
          setCookies: await sessions.signOut(headers),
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
      // Auction bidding is for personal client accounts; the continue page shows the notice.
      if (account.staff) {
        return {
          kind: "redirect",
          step: "staff_not_allowed",
          userId: account.id,
          location: webUrl(continuePath),
        };
      }
      // The platform matches people by email, so it only ever gets a confirmed one. The
      // continue page sends an unconfirmed person to confirm it, then back here.
      if (!account.emailVerified) {
        return {
          kind: "redirect",
          step: "email_unverified",
          userId: account.id,
          location: webUrl(continuePath),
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

    // A plain GET, as the platform's sign-out redirect requires. A cross-site page can therefore
    // sign a person out of LAX (nothing more); the return address is checked first either way.
    async logout(query, headers) {
      const target = parseAllowedLogoutUrl(query.redirectUrl, config);
      if (!target) return { kind: "rejected", reason: "redirect_url" };
      const setCookies = await sessions.signOut(headers);
      return {
        kind: "redirect",
        location: target.href,
        setCookies: [...setCookies, ...config.clearOnSignOut],
      };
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
