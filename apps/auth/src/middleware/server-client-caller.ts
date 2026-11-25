import { createHash } from "node:crypto";
import type { Context } from "hono";
import { parseClientCredentials } from "../routes/oauth-client-auth.js";

/** Server-to-server issuer calls: the token endpoint, token management and LAX Account's routes. */
const SERVER_CALL_PATH =
  /\/(?:oauth2\/(?:token|introspect|revoke)|lax\/account-[a-z-]+(?:\/[a-z-]+)?)$/;

/** The form field that names what a call acts on, in the order that identifies it best. */
const GRANT_FIELDS = ["refresh_token", "code", "subject_token", "token"] as const;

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

export function isServerCall(method: string, path: string): boolean {
  return method === "POST" && SERVER_CALL_PATH.test(path);
}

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

function grantDigest(params: URLSearchParams): string | null {
  for (const field of GRANT_FIELDS) {
    const value = params.get(field);
    if (value) return createHash("sha256").update(`${field}:${value}`).digest("hex");
  }
  return null;
}

/**
 * Identifies a server-to-server call by its authenticated client and the grant it carries, so
 * that rate limits follow who is being served rather than the address of the server asking. A
 * call that carries no client credentials, or whose secret is wrong, is not identified (null)
 * and stays under the per-address limits.
 */
export async function identifyServerCaller(
  c: Context,
  authenticate: ServerClientAuthenticator,
): Promise<ServerCaller | null> {
  const params = await readForm(c.req.raw);
  if (!params) return null;
  const credentials = parseClientCredentials(c.req.header("authorization"), params);
  if (!credentials) return null;
  const clientId = await authenticate(credentials.clientId, credentials.clientSecret);
  return clientId ? { clientId, grantKey: grantDigest(params) } : null;
}
