import { createHash } from "node:crypto";
import {
  OidcClientKind,
  REGISTERED_OIDC_CLIENTS,
  type RegisteredOidcClientId,
} from "@auction/identity-contracts";

/** The environment the registration reads; secrets are `OIDC_CLIENT_SECRET_<CLIENT_ID>`. */
export type OidcRegistrationEnv = Readonly<Record<string, string | undefined>>;

/** One `oauth_application` row as the registration writes it. */
export type OidcClientRegistration = {
  clientId: RegisteredOidcClientId;
  kind: OidcClientKind;
  name: string;
  /** Stored hash, or null for a public client and for a disabled client given no secret. */
  clientSecret: string | null;
  redirectUrls: string;
  type: "web" | "public";
  disabled: boolean;
  backchannelLogoutUri: string | null;
  backchannelLogoutSessionRequired: boolean;
  metadata: string;
};

export type OidcRegistrationPlan = {
  registrations: OidcClientRegistration[];
  /** A run over the whole registry also retires clients that are no longer in it. */
  fullRegistry: boolean;
};

export function oidcClientSecretEnvName(clientId: RegisteredOidcClientId): string {
  return `OIDC_CLIENT_SECRET_${clientId.replaceAll("-", "_").toUpperCase()}`;
}

export function hashOidcClientSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("base64url");
}

function backchannelLogoutUri(
  clientId: RegisteredOidcClientId,
  environment: "production" | "test",
): string | undefined {
  const client = REGISTERED_OIDC_CLIENTS[clientId];
  return environment === "test"
    ? (client.testBackchannelLogoutUri ?? client.backchannelLogoutUri)
    : client.backchannelLogoutUri;
}

export function buildOidcClientMetadata(
  clientId: RegisteredOidcClientId,
  environment: "production" | "test" = "production",
): string {
  const client = REGISTERED_OIDC_CLIENTS[clientId];
  return JSON.stringify({
    allowedScopes: client.allowedScopes,
    allowedResources: client.allowedResources,
    pkceRequired: client.pkceRequired,
    postLogoutRedirectUris: client.postLogoutRedirectUris,
    backchannelLogoutUri: backchannelLogoutUri(clientId, environment),
    backchannelLogoutSessionRequired: client.backchannelLogoutSessionRequired,
  });
}

export function assertBackchannelLogoutUriAllowed(
  uri: string | undefined,
  production: boolean,
): void {
  if (!uri) return;
  const parsed = new URL(uri);
  if (parsed.protocol === "https:") return;
  if (!production && parsed.protocol === "http:" && parsed.hostname === "localhost") return;
  throw new Error(
    "OIDC back-channel logout URI must use HTTPS (localhost HTTP is development-only)",
  );
}

function readList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function isRegisteredClientId(value: string): value is RegisteredOidcClientId {
  return Object.hasOwn(REGISTERED_OIDC_CLIENTS, value);
}

/**
 * The clients an environment does not run, from `OIDC_DISABLED_CLIENT_IDS`. An unknown id is an
 * error rather than ignored: a misspelt id would otherwise leave that client enabled.
 */
export function readDisabledOidcClientIds(env: OidcRegistrationEnv): Set<RegisteredOidcClientId> {
  const ids = readList(env.OIDC_DISABLED_CLIENT_IDS);
  const unknown = ids.filter((id) => !isRegisteredClientId(id));
  if (unknown.length > 0) {
    throw new Error(`OIDC_DISABLED_CLIENT_IDS names unregistered clients: ${unknown.join(", ")}`);
  }
  return new Set(ids as RegisteredOidcClientId[]);
}

/**
 * Decides every `oauth_application` row before anything is written, so a missing secret stops
 * the run with the database untouched.
 *
 * - Production always registers the whole registry (`OIDC_CLIENT_IDS` is refused there).
 * - A client in `OIDC_DISABLED_CLIENT_IDS` is written disabled, and needs no secret: the issuer
 *   refuses its authorisation and token requests. A secret supplied for it is still stored.
 * - Every other confidential client must have its secret.
 */
export function planOidcClientRegistrations(env: OidcRegistrationEnv): OidcRegistrationPlan {
  const production = env.NODE_ENV === "production";
  const selectedIds = readList(env.OIDC_CLIENT_IDS);
  if (production && selectedIds.length > 0) {
    throw new Error("OIDC_CLIENT_IDS is not allowed in production; configure the full registry");
  }
  const disabledIds = readDisabledOidcClientIds(env);
  const environment = env.APP_ENV === "test" ? "test" : "production";
  const clients = Object.values(REGISTERED_OIDC_CLIENTS).filter(
    (client) => selectedIds.length === 0 || selectedIds.includes(client.clientId),
  );

  const registrations = clients.map((client): OidcClientRegistration => {
    const selectedBackchannelLogoutUri = backchannelLogoutUri(client.clientId, environment);
    assertBackchannelLogoutUriAllowed(selectedBackchannelLogoutUri, production);
    const isConfidential = client.kind === OidcClientKind.Confidential;
    const disabled = disabledIds.has(client.clientId);
    const envName = oidcClientSecretEnvName(client.clientId);
    const rawSecret = env[envName]?.trim();
    if (isConfidential && !disabled && !rawSecret) {
      throw new Error(`${envName} is required for confidential client ${client.clientId}`);
    }
    return {
      clientId: client.clientId,
      kind: client.kind,
      name: client.displayName,
      clientSecret: rawSecret ? hashOidcClientSecret(rawSecret) : null,
      redirectUrls: client.redirectUris.join(","),
      type: isConfidential ? "web" : "public",
      disabled,
      backchannelLogoutUri: selectedBackchannelLogoutUri ?? null,
      backchannelLogoutSessionRequired: client.backchannelLogoutSessionRequired ?? false,
      metadata: buildOidcClientMetadata(client.clientId, environment),
    };
  });

  return { registrations, fullRegistry: selectedIds.length === 0 };
}
