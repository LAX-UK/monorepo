import { createHmac, timingSafeEqual } from "node:crypto";
import type { createAuth } from "@auction/auth";
import { AUTH_ROUTE_PATH } from "@auction/identity-contracts";
import type {
  AuthorizeGateSubject,
  TwoFactorAuthorizeGate,
} from "../infrastructure/two-factor-authorize-gate.middleware.js";
import {
  createAuthorizationServerErrorResponse,
  replaceAuthorizationResponseTarget,
} from "../services/oidc-session-coordinator.js";
import { type SecurityEffectLogger, describeError } from "../services/settle-security-effect.js";

/** What Better Auth stored with an authorisation code when it issued it. */
export type IssuedAuthorizationRequest = {
  clientId: string;
  redirectURI: string;
  scope: string[];
  state?: string | null;
  codeChallenge?: string | null;
  codeChallengeMethod?: string | null;
  nonce?: string | null;
};

export type AuthorizationRequestStore = {
  findIssuedCode(code: string): Promise<IssuedAuthorizationRequest | null>;
  /** Makes an issued code unusable, so it can never be exchanged at the token endpoint. */
  discardIssuedCode(code: string): Promise<void>;
  /**
   * The authorize request Better Auth kept while the person signed in (its signed
   * `oidc_login_prompt` cookie), or null when the browser sent none or its signature is wrong.
   */
  readLoginPrompt(headers: Headers): Promise<Record<string, unknown> | null>;
};

/**
 * Runs the two-step gate on a response that carries an authorisation code. Returns the response to
 * send instead when the gate refuses the code, or null when the code may go to the client.
 */
export type IssuedAuthorizationCodeGate = (input: {
  request: Request;
  response: Response;
  code: string;
  subject: AuthorizeGateSubject;
}) => Promise<Response | null>;

const LOGIN_PROMPT_COOKIE = "oidc_login_prompt";
const AUTHORIZE_PATH = `${AUTH_ROUTE_PATH}/oauth2/authorize`;

/**
 * Better Auth issues a code from several endpoints: `GET /oauth2/authorize`, its after-hook that
 * resumes the authorize request once any endpoint sets a session (password, email link, a two-step
 * verification), and `POST /oauth2/consent`. Only the first passes through the gate middleware,
 * so every code is checked here as well, against the request it was issued for. A code the gate
 * refuses is discarded and never leaves the issuer; the browser is sent to the gate's step instead.
 */
export function createIssuedAuthorizationCodeGate(options: {
  gate: TwoFactorAuthorizeGate;
  requests: AuthorizationRequestStore;
  log: SecurityEffectLogger;
}): IssuedAuthorizationCodeGate {
  const discard = async (code: string, path: string) => {
    await options.requests.discardIssuedCode(code).catch((error: unknown) => {
      // The code is never sent to the client, and an unbound code cannot be exchanged.
      options.log.error({ ...describeError(error), path }, "auth_issued_code_discard_failed");
    });
  };
  return async ({ request, response, code, subject }) => {
    const path = new URL(request.url).pathname.replace(/\/+$/, "");
    try {
      const issued = await options.requests.findIssuedCode(code);
      if (!issued) {
        options.log.error({ path }, "auth_issued_code_not_found");
        return createAuthorizationServerErrorResponse(response, request.url);
      }
      const params = await authorizeParamsForIssuedCode({
        request,
        path,
        issued,
        responseState: readResponseState(response, request.url),
        loginPrompt: () => options.requests.readLoginPrompt(request.headers),
      });
      const outcome = await options.gate({ params, subject });
      if (outcome.kind === "pass") return null;
      await discard(code, path);
      return replaceAuthorizationResponseTarget(response, outcome.location, request.url);
    } catch (error) {
      options.log.error({ ...describeError(error), path }, "auth_issued_code_gate_failed");
      await discard(code, path);
      return createAuthorizationServerErrorResponse(response, request.url);
    }
  };
}

/**
 * The parameters of the authorize request a code answers. A direct authorize has them in its URL;
 * a resumed one in the login-prompt cookie Better Auth just used. Both are trusted only when they
 * name the client and redirect the code was stored for; otherwise the stored request is used,
 * which keeps everything the gate and the hosted pages need except `prompt` and `acr_values`.
 */
async function authorizeParamsForIssuedCode(input: {
  request: Request;
  path: string;
  issued: IssuedAuthorizationRequest;
  responseState: string | null;
  loginPrompt: () => Promise<Record<string, unknown> | null>;
}): Promise<URLSearchParams> {
  const { issued } = input;
  const matches = (params: URLSearchParams) =>
    params.get("client_id") === issued.clientId &&
    params.get("redirect_uri") === issued.redirectURI;

  if (input.request.method === "GET" && input.path === AUTHORIZE_PATH) {
    const direct = new URL(input.request.url).searchParams;
    if (matches(direct)) return direct;
  }

  const prompt = await input.loginPrompt();
  if (prompt) {
    const resumed = new URLSearchParams();
    for (const [key, value] of Object.entries(prompt)) {
      if (typeof value === "string") resumed.set(key, value);
    }
    if (matches(resumed)) {
      // Better Auth drops `login` from the prompt when it resumes, since the person just signed in.
      const remaining = (resumed.get("prompt") ?? "")
        .split(/\s+/)
        .filter((part) => part && part !== "login");
      if (remaining.length > 0) resumed.set("prompt", remaining.join(" "));
      else resumed.delete("prompt");
      return resumed;
    }
  }

  const stored = new URLSearchParams({
    client_id: issued.clientId,
    redirect_uri: issued.redirectURI,
    response_type: "code",
    scope: issued.scope.join(" "),
  });
  const state = input.responseState ?? issued.state ?? null;
  if (state) stored.set("state", state);
  if (issued.codeChallenge) stored.set("code_challenge", issued.codeChallenge);
  if (issued.codeChallengeMethod) stored.set("code_challenge_method", issued.codeChallengeMethod);
  if (issued.nonce) stored.set("nonce", issued.nonce);
  return stored;
}

function readResponseState(response: Response, requestUrl: string): string | null {
  const location = response.headers.get("location");
  if (!location) return null;
  try {
    return new URL(location, requestUrl).searchParams.get("state");
  } catch {
    return null;
  }
}

type BetterAuthInternals = {
  secret: string;
  internalAdapter: {
    findVerificationValue(identifier: string): Promise<{ value: string } | null>;
    deleteVerificationByIdentifier(identifier: string): Promise<void>;
  };
};

/** Better Auth's own verification store and signing secret, read through its context. */
export function createBetterAuthAuthorizationRequestStore(
  auth: ReturnType<typeof createAuth>,
): AuthorizationRequestStore {
  const internals = () => (auth as unknown as { $context: Promise<BetterAuthInternals> }).$context;
  return {
    async findIssuedCode(code) {
      const found = await (await internals()).internalAdapter.findVerificationValue(code);
      if (!found) return null;
      const value = JSON.parse(found.value) as Partial<IssuedAuthorizationRequest>;
      if (typeof value.clientId !== "string" || typeof value.redirectURI !== "string") return null;
      return {
        clientId: value.clientId,
        redirectURI: value.redirectURI,
        scope: Array.isArray(value.scope) ? value.scope.filter((s) => typeof s === "string") : [],
        state: value.state ?? null,
        codeChallenge: value.codeChallenge ?? null,
        codeChallengeMethod: value.codeChallengeMethod ?? null,
        nonce: value.nonce ?? null,
      };
    },
    async discardIssuedCode(code) {
      await (await internals()).internalAdapter.deleteVerificationByIdentifier(code);
    },
    async readLoginPrompt(headers) {
      const raw = readCookie(headers.get("cookie"), LOGIN_PROMPT_COOKIE);
      if (!raw) return null;
      const value = verifySignedCookieValue(raw, (await internals()).secret);
      if (!value) return null;
      try {
        const parsed = JSON.parse(value) as unknown;
        return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    },
  };
}

/** The first cookie of that name, decoded, as Better Auth's cookie parser reads it. */
function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0 || part.slice(0, separator).trim() !== name) continue;
    let value = part.slice(separator + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

/** Checks a Better Auth signed cookie (`value.base64(HMAC-SHA256(secret, value))`). */
function verifySignedCookieValue(raw: string, secret: string): string | null {
  const separator = raw.lastIndexOf(".");
  if (separator < 1) return null;
  const value = raw.slice(0, separator);
  const signature = Buffer.from(raw.slice(separator + 1), "base64");
  const expected = createHmac("sha256", secret).update(value).digest();
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
  return value;
}
