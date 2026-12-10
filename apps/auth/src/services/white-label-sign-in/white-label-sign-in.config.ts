import { Buffer } from "node:buffer";
import { AUCTIONS_SIGN_IN_AUTHORISE_PATH } from "@auction/identity-contracts";

export const ATG_SSO_AUDIENCE = "whitelabel";
export const ATG_SSO_TOKEN_LIFETIME_SEC = 30 * 60;

export type AtgSsoConfig = {
  /** HMAC key bytes for HS256. */
  signingKey: Buffer;
  issuer: string;
  tenantId: string;
  /** `{identityUrl}/signin-sso` receives the token. */
  identityUrl: URL;
  /** The issuer's own authorise URL; accepted as `redirectUrl` alongside a path on the identity host. */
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
    authoriseUrl: new URL(AUCTIONS_SIGN_IN_AUTHORISE_PATH, env.OIDC_ISSUER_URL),
    returnHosts: new Set(env.ATG_SSO_RETURN_HOSTS.map((h) => h.toLowerCase())),
    bidOrigin: env.WEB_ORIGIN.replace(/\/+$/, ""),
    tokenLifetimeSec: ATG_SSO_TOKEN_LIFETIME_SEC,
  };
}

/**
 * lax auctions' own address, for the way back from LAX sign-in. The first allowed return host,
 * and only while the sign-in is on, so a page never offers a way to a site that isn't connected.
 */
export function auctionsOriginFromEnv(
  env: Pick<AtgSsoConfigEnv, "ATG_SSO_ENABLED" | "ATG_SSO_RETURN_HOSTS">,
): string | undefined {
  const host = env.ATG_SSO_ENABLED ? env.ATG_SSO_RETURN_HOSTS[0]?.trim().toLowerCase() : undefined;
  return host ? `https://${host}` : undefined;
}
