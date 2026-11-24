import type { TwoFactorRequirement, createAuth } from "@auction/auth";
import { appendOidcAuthorizeParams, decideAuthorizeTwoFactorStep } from "@auction/auth";
import {
  AUTH_ROUTE_PATH,
  OIDC_ACR_SILVER,
  REGISTERED_OIDC_CLIENTS,
  REGISTERED_OIDC_CLIENT_IDS,
  type RegisteredOidcClientId,
} from "@auction/identity-contracts";
import type { IdentityDatabase } from "@auction/identity-db";
import { account, user } from "@auction/identity-db/schema";
import { and, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import type { OidcRpSessionRepository } from "../services/oidc-session-coordinator.js";
import { IDENTIFY_ONLY } from "../services/session-read-query.js";

function requestsSilverAcr(acrValues: string | null): boolean {
  if (!acrValues) return false;
  return acrValues.split(/\s+/).some((part) => part.trim() === OIDC_ACR_SILVER);
}

function oauthErrorRedirect(
  redirectUri: string,
  state: string | null,
  error: string,
  description: string,
): string {
  const target = new URL(redirectUri);
  target.searchParams.set("error", error);
  target.searchParams.set("error_description", description);
  if (state) target.searchParams.set("state", state);
  return target.toString();
}

/** Hosted-page hint for why setup is forced; never forwarded to /oauth2/authorize. */
function requiredByHint(requirement: TwoFactorRequirement): "staff" | "org" | null {
  const [first] = requirement.sources;
  return first?.scope ?? null;
}

/**
 * LAX Account stays reachable when only an organisation asks for two-step verification: its
 * Security page is where a member sets a password and an authenticator app, so locking them out
 * of it would leave no way to meet the requirement. A staff requirement is never exempted.
 */
export function requirementForClient(
  requirement: TwoFactorRequirement,
  clientId: RegisteredOidcClientId,
): TwoFactorRequirement {
  if (
    clientId === REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB &&
    requirement.sources.length > 0 &&
    requirement.sources.every((source) => source.scope === "org")
  ) {
    return { required: false, sources: [] };
  }
  return requirement;
}

/** What the gate needs to know about a person's second step before it decides. */
export type TwoFactorEnrolmentReader = (
  subjectId: string,
) => Promise<{ twoFactorEnabled: boolean; canEnrolTotp: boolean }>;

/** Reads the person's authenticator state and whether they have a password to enrol one with. */
export function createDrizzleTwoFactorEnrolmentReader(
  db: IdentityDatabase,
): TwoFactorEnrolmentReader {
  return async (subjectId) => {
    const [subject] = await db
      .select({ twoFactorEnabled: user.twoFactorEnabled })
      .from(user)
      .where(eq(user.id, subjectId))
      .limit(1);
    const [credentialAccount] = await db
      .select({ id: account.id })
      .from(account)
      .where(and(eq(account.userId, subjectId), eq(account.providerId, "credential")))
      .limit(1);
    return {
      twoFactorEnabled: Boolean(subject?.twoFactorEnabled),
      canEnrolTotp: Boolean(credentialAccount?.id),
    };
  };
}

/** The signed-in browser session an authorisation request is for, as Better Auth reads it. */
export type AuthorizeGateSubject = { identitySessionId: string; subjectId: string };

export type TwoFactorAuthorizeGateOutcome =
  | { kind: "pass" }
  /** Send the browser here instead of issuing (or handing over) an authorisation code. */
  | { kind: "redirect"; location: string };

/**
 * Decides whether an authorisation request may get a code: always asks for two-step verification
 * for `acr_values=silver`, and for subjects whose staff or organisation policy requires it (D35).
 *
 * This is the only implementation. It runs before Better Auth on a direct `GET /oauth2/authorize`
 * (see `createTwoFactorAuthorizeGateMiddleware`) and again on every response that carries a code,
 * whichever endpoint produced it: an authorize resumed after sign-in, consent, or a two-step
 * verification (see `createAuthRequestHandler`).
 */
export type TwoFactorAuthorizeGate = (input: {
  /** The authorisation request's parameters (client, redirect, state, PKCE, prompt, acr). */
  params: URLSearchParams;
  subject: AuthorizeGateSubject | null;
}) => Promise<TwoFactorAuthorizeGateOutcome>;

export function createTwoFactorAuthorizeGate(options: {
  sessions: Pick<OidcRpSessionRepository, "findIdentitySession">;
  readRequirement: (subjectId: string) => Promise<TwoFactorRequirement>;
  readEnrolment: TwoFactorEnrolmentReader;
  issuerOrigin: string;
}): TwoFactorAuthorizeGate {
  const PASS = { kind: "pass" } as const;
  const redirect = (location: string): TwoFactorAuthorizeGateOutcome => ({
    kind: "redirect",
    location,
  });
  return async ({ params, subject }) => {
    const requestsSilver = requestsSilverAcr(params.get("acr_values"));
    const silent = (params.get("prompt") ?? "").split(/\s+/).includes("none");
    const redirectUri = params.get("redirect_uri");
    const state = params.get("state");
    const clientId = params.get("client_id") as RegisteredOidcClientId | null;
    if (!redirectUri || !clientId || !(clientId in REGISTERED_OIDC_CLIENTS)) return PASS;
    // Signed out: Better Auth sends the person to sign in, and the gate runs again on the code
    // that the resumed request issues.
    if (!subject) return PASS;

    const identitySession = await options.sessions.findIdentitySession(subject.identitySessionId);
    if (!identitySession || identitySession.subjectId !== subject.subjectId) return PASS;
    if (identitySession.mfaCompletedAt) return PASS;

    const requirement = requirementForClient(
      await options.readRequirement(subject.subjectId),
      clientId,
    );
    if (!requestsSilver && !requirement.required) return PASS;

    const enrolment = await options.readEnrolment(subject.subjectId);
    const step = decideAuthorizeTwoFactorStep({
      requestsSilver,
      requiredByPolicy: requirement.required,
      mfaCompletedAt: identitySession.mfaCompletedAt,
      twoFactorEnabled: enrolment.twoFactorEnabled,
      canEnrolTotp: enrolment.canEnrolTotp,
    });

    if (step === "pass") return PASS;
    if (silent) {
      return redirect(
        oauthErrorRedirect(
          redirectUri,
          state,
          "interaction_required",
          "Two-step verification is required to continue",
        ),
      );
    }
    if (step === "verify") {
      const twoFactor = new URL("/two-factor", options.issuerOrigin);
      appendOidcAuthorizeParams(twoFactor, params, { ensureClientId: clientId });
      return redirect(twoFactor.toString());
    }
    if (step === "setup") {
      const setup = new URL("/two-factor/setup", options.issuerOrigin);
      appendOidcAuthorizeParams(setup, params, { ensureClientId: clientId });
      const hint = requestsSilver ? null : requiredByHint(requirement);
      if (hint) setup.searchParams.set("required_by", hint);
      return redirect(setup.toString());
    }
    if (!requestsSilver) {
      // A policy asks for two-step verification and there is no password to enrol an
      // authenticator app with (the person signs in only with Google or Apple): say so, and
      // start the one step they can take, instead of returning an error nobody can read.
      const password = new URL("/two-factor/password", options.issuerOrigin);
      appendOidcAuthorizeParams(password, params, { ensureClientId: clientId });
      const hint = requiredByHint(requirement);
      if (hint) password.searchParams.set("required_by", hint);
      return redirect(password.toString());
    }
    return redirect(
      oauthErrorRedirect(
        redirectUri,
        state,
        "unmet_authentication_requirements",
        "Multi-factor authentication is required but cannot be configured for this account",
      ),
    );
  };
}

/**
 * Runs the gate before Better Auth on a direct `GET /oauth2/authorize`, so a request that needs
 * two-step verification goes to it without a code being made first.
 */
export function createTwoFactorAuthorizeGateMiddleware(options: {
  auth: ReturnType<typeof createAuth>;
  gate: TwoFactorAuthorizeGate;
}): MiddlewareHandler {
  return async (c, next) => {
    const path = new URL(c.req.url).pathname.replace(/\/+$/, "");
    if (path !== `${AUTH_ROUTE_PATH}/oauth2/authorize`) {
      await next();
      return;
    }
    const liveSession = await options.auth.api.getSession({
      headers: c.req.raw.headers,
      query: IDENTIFY_ONLY,
    });
    const identitySessionId = liveSession?.session?.id;
    const subjectId = liveSession?.user?.id;
    const outcome = await options.gate({
      params: new URL(c.req.url).searchParams,
      subject: identitySessionId && subjectId ? { identitySessionId, subjectId } : null,
    });
    if (outcome.kind === "redirect") return c.redirect(outcome.location, 302);
    await next();
  };
}
