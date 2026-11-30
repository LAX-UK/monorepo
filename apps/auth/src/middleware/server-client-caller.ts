import { createHash } from "node:crypto";
import * as identityContracts from "@auction/identity-contracts";
import type { Context } from "hono";
import { normaliseRequestPath } from "../lib/normalise-request-path.js";
import { parseClientCredentials } from "../routes/oauth-client-auth.js";

/** Standard OAuth endpoints a web server calls with its own client credentials. */
const OAUTH_SERVER_PATH = /\/oauth2\/(?:token|introspect|revoke)$/;

/**
 * LAX Account's server routes, taken from the path constants the Account server itself calls
 * (`/lax/account-*` and `/lax/data-exports*`, including the nested passkey and export paths), so
 * the issuer and its callers cannot drift apart.
 */
const ACCOUNT_SERVER_PATHS: readonly string[] = Object.entries(identityContracts as object).flatMap(
  ([name, value]) =>
    name.endsWith("_PATH") &&
    typeof value === "string" &&
    (value.startsWith("/lax/account-") || value.startsWith("/lax/data-exports"))
      ? [value.toLowerCase()]
      : [],
);

/** True for a path that only LAX Account's server calls. */
export function isAccountServerPath(path: string): boolean {
  const normalised = normaliseRequestPath(path);
  return ACCOUNT_SERVER_PATHS.some((known) => normalised.endsWith(known));
}

/** Server-to-server issuer calls: the token endpoint, token management and LAX Account's routes. */
export function isServerCall(method: string, path: string): boolean {
  if (method !== "POST") return false;
  return OAUTH_SERVER_PATH.test(normaliseRequestPath(path)) || isAccountServerPath(path);
}

/** The form fields that name the grant of an OAuth call, in the order that identifies it best. */
const OAUTH_GRANT_FIELDS = ["refresh_token", "code", "subject_token", "token"] as const;
/**
 * Account routes name the session by its access token. A `code` field there is something a person
 * typed (an SMS code), so it must never choose the grant: every guess would get a fresh budget.
 */
const ACCOUNT_GRANT_FIELDS = ["token"] as const;

/** Proves the secret and says which registered confidential client presented it. */
export type ServerClientAuthenticator = (
  clientId: string,
  clientSecret: string,
) => Promise<string | null>;

export type ServerCaller = {
  /** The authenticated confidential client making the call. */
  clientId: string;
  /** A one-way digest of the grant the call carries, or null when it names none. */
  grantKey: string | null;
};

/** What the call proved about its caller. */
export type ServerCallerIdentity =
  | { kind: "authenticated"; caller: ServerCaller }
  /** Credentials were presented and the secret lookup refused them. */
  | { kind: "rejected" };

async function readForm(request: Request): Promise<URLSearchParams | null> {
  if (!(request.headers.get("content-type") ?? "").includes("application/x-www-form-urlencoded")) {
    return null;
  }
  try {
    return new URLSearchParams(await request.clone().text());
  } catch {
    return null;
  }
}

function grantDigest(params: URLSearchParams, path: string): string | null {
  const fields = isAccountServerPath(path) ? ACCOUNT_GRANT_FIELDS : OAUTH_GRANT_FIELDS;
  for (const field of fields) {
    const value = params.get(field);
    if (value) return createHash("sha256").update(`${field}:${value}`).digest("hex");
  }
  return null;
}

/** The client credentials a server-to-server call presented, before they are checked. */
export type PresentedServerCall = {
  /** The client the call says it is. Not yet proven: only the secret proves it. */
  clientId: string;
  clientSecret: string;
  params: URLSearchParams;
};

/** Reads the credentials a call presents, or null when it carries none. */
export async function presentServerCall(c: Context): Promise<PresentedServerCall | null> {
  const params = await readForm(c.req.raw);
  if (!params) return null;
  const credentials = parseClientCredentials(c.req.header("authorization"), params);
  return credentials ? { ...credentials, params } : null;
}

/**
 * Identifies a server-to-server call by its authenticated client and the grant it carries, so
 * that rate limits follow who is being served rather than the address of the server asking. A
 * call whose secret is wrong is not authenticated and stays under the per-address limits.
 */
export async function authenticateServerCall(
  c: Context,
  presented: PresentedServerCall,
  authenticate: ServerClientAuthenticator,
): Promise<ServerCallerIdentity> {
  const clientId = await authenticate(presented.clientId, presented.clientSecret);
  if (!clientId) return { kind: "rejected" };
  return {
    kind: "authenticated",
    caller: { clientId, grantKey: grantDigest(presented.params, c.req.path) },
  };
}
