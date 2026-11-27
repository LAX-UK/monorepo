import { Buffer } from "node:buffer";
import { ACTING_LEGAL_ENTITY_COOKIE_NAME } from "@auction/types";

/** Paths the auction platform calls on the auth host. Trailing slash as the platform sends it. */
export const ATG_SSO_AUTHORISE_PATH = "/account/authorise/";
export const ATG_SSO_LOGOUT_PATH = "/account/logout/";

/** Web page that sends a person back to authorise after sign-in, or asks for missing details. */
export const AUCTIONS_SIGN_IN_WEB_PATH = "/auctions-sign-in";

/**
 * The web sign-in page with no query: it explains that the link isn't valid and offers the way
 * back. Nothing from the refused request is carried over.
 */
export function invalidLinkUrl(config: Pick<AtgSsoConfig, "webOrigin">): string {
  return `${config.webOrigin}${AUCTIONS_SIGN_IN_WEB_PATH}`;
}

export type AtgSsoConfig = {
  /** HMAC key bytes for HS256. */
  signingKey: Buffer;
  issuer: string;
  tenantId: string;
  /** `{identityUrl}/signin-sso` receives the token. */
  identityUrl: URL;
  /** Our own authorise URL; the only `redirectUrl` accepted. */
  authoriseUrl: URL;
  /** Hosts a sign-in may return to and a sign-out may go back to. */
  returnHosts: ReadonlySet<string>;
  /** LAX web origin (sign-in page, details page, suspended page). */
  webOrigin: string;
  tokenLifetimeSec: number;
  /**
   * Set-Cookie values that clear LAX web state on sign-out, as the web sign-out does: the
   * acting account. (The pending-invite cookie is host-only on lax.bid, so this host can't
   * clear it; it is checked server-side when used.)
   */
  clearOnSignOut: readonly string[];
};

/** Expires the acting-account cookie on the shared cookie domain (and host-only, for local). */
export function actingAccountClearCookies(cookieDomain: string | undefined): string[] {
  const expired = `${ACTING_LEGAL_ENTITY_COOKIE_NAME}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; SameSite=Lax`;
  const domain = cookieDomain?.trim();
  return domain ? [`${expired}; Domain=${domain}`, expired] : [expired];
}

export const ATG_SSO_AUDIENCE = "whitelabel";
export const ATG_SSO_TOKEN_LIFETIME_SEC = 30 * 60;

export function decodeSsoSigningKey(raw: string, encoding: "utf8" | "hex"): Buffer {
  const trimmed = raw.trim();
  return encoding === "hex" ? Buffer.from(trimmed, "hex") : Buffer.from(trimmed, "utf8");
}

type AtgSsoConfigEnv = {
  ATG_SSO_ENABLED: boolean;
  ATG_SSO_SHARED_SECRET?: string | undefined;
  ATG_SSO_SECRET_ENCODING: "utf8" | "hex";
  ATG_SSO_ISSUER?: string | undefined;
  ATG_SSO_TENANT_ID?: string | undefined;
  ATG_SSO_IDENTITY_URL?: string | undefined;
  ATG_SSO_RETURN_HOSTS: string[];
  OIDC_ISSUER_URL: string;
  WEB_ORIGIN: string;
  COOKIE_DOMAIN?: string | undefined;
};

/** Returns null when the feature is off. The env schema has already enforced required values. */
export function loadAtgSsoConfig(env: AtgSsoConfigEnv): AtgSsoConfig | null {
  if (!env.ATG_SSO_ENABLED) return null;
  const secret = env.ATG_SSO_SHARED_SECRET;
  const issuer = env.ATG_SSO_ISSUER;
  const tenantId = env.ATG_SSO_TENANT_ID;
  const identityUrl = env.ATG_SSO_IDENTITY_URL;
  if (!secret || !issuer || !tenantId || !identityUrl) {
    throw new Error("ATG SSO is enabled but its settings are incomplete");
  }
  return {
    signingKey: decodeSsoSigningKey(secret, env.ATG_SSO_SECRET_ENCODING),
    issuer: issuer.trim(),
    tenantId: tenantId.trim(),
    identityUrl: new URL(identityUrl),
    authoriseUrl: new URL(ATG_SSO_AUTHORISE_PATH, env.OIDC_ISSUER_URL),
    returnHosts: new Set(env.ATG_SSO_RETURN_HOSTS.map((h) => h.toLowerCase())),
    webOrigin: env.WEB_ORIGIN.replace(/\/$/, ""),
    tokenLifetimeSec: ATG_SSO_TOKEN_LIFETIME_SEC,
    clearOnSignOut: actingAccountClearCookies(env.COOKIE_DOMAIN),
  };
}
