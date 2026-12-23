import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { oidcSessionClaims } from "./oidc-session-claims.js";

const AUTHORIZATION_CODE_TTL_SEC = 10 * 60;
const OAUTH_SERVER_ERROR_DESCRIPTION = "Authorization request could not be completed";

export type OidcCorrelationFailureReason =
  | "correlation_missing"
  | "session_not_found"
  | "subject_mismatch";

export class OidcAuthorizationCodeCorrelationError extends Error {
  readonly reason: OidcCorrelationFailureReason;

  constructor(reason: OidcCorrelationFailureReason) {
    super("OIDC authorization-code correlation is missing, invalid, or already consumed");
    this.name = "OidcAuthorizationCodeCorrelationError";
    this.reason = reason;
  }
}

export type OidcIdentitySessionEvidence = {
  id: string;
  subjectId: string;
  createdAt: Date;
  lastPasswordAuthAt: Date | null;
  mfaCompletedAt: Date | null;
  socialAuthAt: Date | null;
  lastStepUpAt: Date | null;
  amr?: readonly string[] | undefined;
};

export type OidcCodeCorrelationStore = {
  putIfAbsent(codeHash: string, identitySessionId: string, ttlSec: number): Promise<boolean>;
  /** Read the correlated identity session without consuming the authorization code. */
  peek(codeHash: string): Promise<string | null>;
  /** Remove the correlation after a successful authorization_code token response. */
  finalize(codeHash: string): Promise<void>;
};

export type OidcRpSessionRepository = {
  findIdentitySession(identitySessionId: string): Promise<OidcIdentitySessionEvidence | null>;
  upsertRpSession(input: {
    clientId: string;
    subjectId: string;
    sid: string;
    identitySessionId: string;
    seenAt: Date;
  }): Promise<void>;
};

type TokenRequestContext = {
  codeHash: string;
  /** Cached for the lifetime of one authorization_code token request (Better Auth may resolve claims more than once). */
  identitySession?: Promise<OidcIdentitySessionEvidence>;
};

export function hashAuthorizationCode(code: string): string {
  return createHash("sha256").update(code).digest("base64url");
}

export async function readAuthorizationCode(request: Request): Promise<string | null> {
  if (request.method !== "POST") return null;
  const contentType = request.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      const body = (await request.clone().json()) as Record<string, unknown>;
      return body.grant_type === "authorization_code" && typeof body.code === "string"
        ? body.code
        : null;
    }
    const body = await request.clone().formData();
    return body.get("grant_type") === "authorization_code" && typeof body.get("code") === "string"
      ? (body.get("code") as string)
      : null;
  } catch {
    return null;
  }
}

export async function readAuthorizationCodeFromResponse(
  response: Response,
  responseUrl?: string,
): Promise<string | null> {
  if (response.status < 200 || response.status >= 400) return null;
  const location = response.headers.get("location");
  if (location) return new URL(location, responseUrl).searchParams.get("code");
  if (!(response.headers.get("content-type") ?? "").includes("application/json")) return null;
  try {
    const body = (await response.clone().json()) as Record<string, unknown>;
    const redirect =
      typeof body.redirectURI === "string"
        ? body.redirectURI
        : typeof body.url === "string"
          ? body.url
          : null;
    return redirect ? new URL(redirect).searchParams.get("code") : null;
  } catch {
    return null;
  }
}

/**
 * Replaces an already validated Better Auth authorization redirect with an
 * OAuth server_error. It intentionally derives the target only from Better
 * Auth's response, never from an unvalidated request redirect_uri.
 */
export async function createAuthorizationServerErrorResponse(
  response: Response,
  responseUrl?: string,
): Promise<Response> {
  const location = response.headers.get("location");
  if (location) {
    const redirect = new URL(location, responseUrl);
    redirect.searchParams.delete("code");
    redirect.searchParams.set("error", "server_error");
    redirect.searchParams.set("error_description", OAUTH_SERVER_ERROR_DESCRIPTION);
    const headers = new Headers(response.headers);
    headers.set("location", redirect.toString());
    return new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await response.clone().json()) as Record<string, unknown>;
    const redirectKey =
      typeof body.redirectURI === "string"
        ? "redirectURI"
        : typeof body.url === "string"
          ? "url"
          : null;
    if (redirectKey) {
      const redirect = new URL(body[redirectKey] as string);
      redirect.searchParams.delete("code");
      redirect.searchParams.set("error", "server_error");
      redirect.searchParams.set("error_description", OAUTH_SERVER_ERROR_DESCRIPTION);
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      return Response.json(
        { ...body, [redirectKey]: redirect.toString() },
        { status: response.status, statusText: response.statusText, headers },
      );
    }
  }

  return Response.json(
    { error: "server_error", error_description: OAUTH_SERVER_ERROR_DESCRIPTION },
    { status: 500 },
  );
}

/**
 * Replaces the target of a Better Auth authorization response that carried a code (a redirect,
 * or the `{ url }` / `{ redirectURI }` JSON a browser fetch gets) with `location`, keeping its
 * status and headers so a session cookie set by the same response still reaches the browser.
 * The code itself is dropped with the old target.
 */
export async function replaceAuthorizationResponseTarget(
  response: Response,
  location: string,
  responseUrl?: string,
): Promise<Response> {
  if (response.headers.get("location")) {
    const headers = new Headers(response.headers);
    headers.set("location", location);
    headers.delete("content-length");
    return new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  if ((response.headers.get("content-type") ?? "").includes("application/json")) {
    const body = (await response
      .clone()
      .json()
      .catch(() => null)) as Record<string, unknown> | null;
    const redirectKey =
      typeof body?.redirectURI === "string"
        ? "redirectURI"
        : typeof body?.url === "string"
          ? "url"
          : null;
    if (body && redirectKey) {
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      return Response.json(
        { ...body, [redirectKey]: location },
        { status: response.status, statusText: response.statusText, headers },
      );
    }
  }
  return createAuthorizationServerErrorResponse(response, responseUrl);
}

/**
 * Bridges Better Auth's authorization response to its supported
 * `getAdditionalUserInfoClaim` callback without retaining raw authorization codes.
 */
export class OidcSessionCoordinator {
  readonly #requestContext = new AsyncLocalStorage<TokenRequestContext>();

  constructor(
    private readonly correlations: OidcCodeCorrelationStore,
    private readonly sessions: OidcRpSessionRepository,
    private readonly now: () => Date = () => new Date(),
    private readonly onCorrelationFailure?: (reason: OidcCorrelationFailureReason) => void,
  ) {}

  #failCorrelation(reason: OidcCorrelationFailureReason): never {
    this.onCorrelationFailure?.(reason);
    throw new OidcAuthorizationCodeCorrelationError(reason);
  }

  async captureAuthorizationSession(response: Response, identitySessionId: string): Promise<void> {
    const code = await readAuthorizationCodeFromResponse(response);
    if (!code) return;
    const stored = await this.correlations.putIfAbsent(
      hashAuthorizationCode(code),
      identitySessionId,
      AUTHORIZATION_CODE_TTL_SEC,
    );
    if (!stored) throw new Error("OIDC authorization-code correlation collision");
  }

  async runTokenRequest<T>(code: string | null, operation: () => Promise<T>): Promise<T> {
    if (!code) return operation();
    const codeHash = hashAuthorizationCode(code);
    return this.#requestContext.run({ codeHash }, async () => {
      const result = await operation();
      if (result instanceof Response && result.ok) {
        await this.correlations.finalize(codeHash);
      }
      return result;
    });
  }

  async #identitySessionForAuthorizationCode(
    requestContext: TokenRequestContext,
  ): Promise<OidcIdentitySessionEvidence> {
    requestContext.identitySession ??= (async () => {
      const identitySessionId = await this.correlations.peek(requestContext.codeHash);
      if (!identitySessionId) this.#failCorrelation("correlation_missing");
      const identitySession = await this.sessions.findIdentitySession(identitySessionId);
      if (!identitySession) this.#failCorrelation("session_not_found");
      return identitySession;
    })();
    return requestContext.identitySession;
  }

  async resolveIdTokenClaims(input: {
    subjectId: string;
    clientId: string;
  }): Promise<{ sid?: string; auth_time?: number; acr?: string; amr?: string[] }> {
    const requestContext = this.#requestContext.getStore();
    // The supported callback also serves /userinfo. Session claims belong only
    // to authorization-code id_token issuance.
    if (!requestContext) return {};

    const identitySession = await this.#identitySessionForAuthorizationCode(requestContext);
    if (identitySession.subjectId !== input.subjectId) {
      this.#failCorrelation("subject_mismatch");
    }

    const sid = identitySession.id;
    await this.sessions.upsertRpSession({
      clientId: input.clientId,
      subjectId: input.subjectId,
      sid,
      identitySessionId: identitySession.id,
      seenAt: this.now(),
    });

    return oidcSessionClaims(identitySession);
  }
}
