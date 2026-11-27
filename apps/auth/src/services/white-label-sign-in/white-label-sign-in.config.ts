import { Buffer } from "node:buffer";

/** Paths the auction platform calls on the issuer, with the trailing slash it sends. */
export const ATG_SSO_AUTHORISE_PATH = "/account/authorise/";
export const ATG_SSO_LOGOUT_PATH = "/account/logout/";

/** The Bid page that signs a person in, asks for missing details, then returns to authorise. */
export const BID_CONTINUE_PATH = "/auctions-sign-in";

export const ATG_SSO_AUDIENCE = "whitelabel";
export const ATG_SSO_TOKEN_LIFETIME_SEC = 30 * 60;

export type AtgSsoConfig = {
  /** HMAC key bytes for HS256. */
  signingKey: Buffer;
  issuer: string;
  tenantId: string;
  /** `{identityUrl}/signin-sso` receives the token. */
  identityUrl: URL;
  /** The issuer's own authorise URL; the only `redirectUrl` accepted. */
  authoriseUrl: URL;
  /** Hosts a sign-in may return to; a sign-out may also return to the identity URL's host. */
  returnHosts: ReadonlySet<string>;
  /** Bid's web origin (continue page, suspended page). */
  bidOrigin: string;
  tokenLifetimeSec: number;
};

export function decodeSsoSigningKey(raw: string, encoding: "utf8" | "hex"): Buffer {
  const trimmed = raw.trim();
  return encoding === "hex" ? Buffer.from(trimmed, "hex") : Buffer.from(trimmed, "utf8");
}

export type AtgSsoConfigEnv = {
  ATG_SSO_ENABLED: boolean;
  ATG_SSO_SHARED_SECRET?: string | undefined;
  ATG_SSO_SECRET_ENCODING: "utf8" | "hex";
  ATG_SSO_ISSUER?: string | undefined;
  ATG_SSO_TENANT_ID?: string | undefined;
  ATG_SSO_IDENTITY_URL?: string | undefined;
  ATG_SSO_RETURN_HOSTS: string[];
  OIDC_ISSUER_URL: string;
  WEB_ORIGIN: string;
};

/** Null while the feature is off. The env schema has already refused incomplete settings. */
export function loadAtgSsoConfig(env: AtgSsoConfigEnv): AtgSsoConfig | null {
  if (!env.ATG_SSO_ENABLED) return null;
  const { ATG_SSO_SHARED_SECRET: secret, ATG_SSO_ISSUER: issuer } = env;
  const { ATG_SSO_TENANT_ID: tenantId, ATG_SSO_IDENTITY_URL: identityUrl } = env;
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
    bidOrigin: env.WEB_ORIGIN.replace(/\/+$/, ""),
    tokenLifetimeSec: ATG_SSO_TOKEN_LIFETIME_SEC,
  };
}
