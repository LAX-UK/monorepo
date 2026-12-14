import {
  type SecurityNoticePublisher,
  type SessionStampStore,
  stampLastPasswordAuthFromSignInResponse,
  stampMfaCompletedFromResponse,
  stampSocialAuthFromResponse,
} from "@auction/auth";
import { knownLinkErrorCode } from "@auction/auth";
import type { createAuth } from "@auction/auth";
import { ACCOUNT_ACTION_DONE_PATH } from "@auction/identity-contracts";
import type {
  DurableSecurityEffects,
  SecurityEffectJob,
} from "../services/durable-security-effects.js";
import {
  type OidcSessionCoordinator,
  createAuthorizationServerErrorResponse,
  readAuthorizationCodeFromResponse,
} from "../services/oidc-session-coordinator.js";
import { IDENTIFY_ONLY } from "../services/session-read-query.js";
import type {
  SessionSnapshot,
  SessionSnapshotReader,
} from "../services/session-takeover.service.js";
import {
  SECURITY_EFFECT_RETRY_DELAYS_MS,
  type SecurityEffectLogger,
  describeError,
  settleSecurityEffect,
} from "../services/settle-security-effect.js";
import type { TwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import {
  completesTwoFactorChallenge,
  headersWithResponseSessionCookie,
  withSessionDataClearedOnLogout,
} from "./better-auth-session-cookies.js";
import type { DeviceSessionHook } from "./device-session-hook.js";
import type { IssuedAuthorizationCodeGate } from "./issued-authorization-code-gate.js";
import { type PasskeyRequestPorts, createPasskeyRequestPolicy } from "./passkey-request-policy.js";

export { SECURITY_EFFECT_RETRY_DELAYS_MS };

export type AuthRequestHandler = (
  request: Request,
  authorizationCode?: string | null,
) => Promise<Response>;

export type AuthRequestLogger = SecurityEffectLogger;

type ChangeNoticeKind =
  | "password_changed"
  | "two_factor_enabled"
  | "two_factor_disabled"
  | "backup_codes_regenerated";

export function createAuthRequestHandler(options: {
  log: AuthRequestLogger;
  /** Runs revocations and event publication with durable retries; see `DurableSecurityEffects`. */
  durable: Pick<DurableSecurityEffects, "settle">;
  /** Emails the person about 2FA, backup code and password changes. Never throws. */
  notices: SecurityNoticePublisher;
  sessionStampStore: SessionStampStore;
  readTwoFactorRequirement: TwoFactorRequirementReader;
  auth: ReturnType<typeof createAuth>;
  /** Gives the browser its device marker and lets a new sign-in take over the browser's record. */
  deviceSessions: DeviceSessionHook;
  /**
   * Reads the browser's record before a change that replaces it (turning two-step verification on
   * or off), because the sign-in library deletes it in that same request.
   */
  sessionSnapshots: SessionSnapshotReader;
  oidcSessions: Pick<OidcSessionCoordinator, "runTokenRequest" | "captureAuthorizationSession">;
  /**
   * The two-step gate, run on every response that carries an authorisation code, whichever
   * endpoint issued it; see `createIssuedAuthorizationCodeGate`.
   */
  issuedCodeGate: IssuedAuthorizationCodeGate;
  /** Passkeys, when this environment offers them; see `createPasskeyRequestPolicy`. */
  passkeys?: PasskeyRequestPorts;
}): AuthRequestHandler {
  const passkeyPolicy = createPasskeyRequestPolicy({
    log: options.log,
    auth: options.auth,
    sessionStampStore: options.sessionStampStore,
    passkeys: options.passkeys,
  });
  return async (request, authorizationCode = null) => {
    const path = new URL(request.url).pathname;
    const logoutSensitive =
      path.endsWith("/sign-out") ||
      path.endsWith("/revoke-session") ||
      path.endsWith("/revoke-sessions") ||
      path.endsWith("/change-password") ||
      path.endsWith("/reset-password") ||
      path.endsWith("/oauth2/endsession");
    const twoFactorSensitive =
      path.endsWith("/two-factor/disable") ||
      path.endsWith("/two-factor/enable") ||
      path.endsWith("/two-factor/verify-totp") ||
      path.endsWith("/two-factor/verify-otp") ||
      path.endsWith("/two-factor/generate-backup-codes");
    // Both lookups run before Better Auth changes anything, so failing closed here costs
    // the user a retry and nothing else: without the session we cannot revoke the old
    // sessions afterwards, and without the policy we cannot tell whether 2FA may be turned off.
    let priorSession: Awaited<ReturnType<typeof options.auth.api.getSession>> = null;
    if (logoutSensitive || twoFactorSensitive) {
      try {
        priorSession = await options.auth.api.getSession({
          headers: request.headers,
          query: IDENTIFY_ONLY,
        });
      } catch (error) {
        options.log.error({ ...describeError(error), path }, "auth_prior_session_lookup_failed");
        return temporarilyUnavailableResponse();
      }
    }
    if (path.endsWith("/two-factor/disable") && priorSession?.user?.id) {
      try {
        const requirement = await options.readTwoFactorRequirement(priorSession.user.id);
        if (requirement.required) return twoFactorRequiredByPolicyResponse();
      } catch (error) {
        options.log.error(
          { ...describeError(error), path, userId: priorSession.user.id },
          "auth_two_factor_requirement_lookup_failed",
        );
        return temporarilyUnavailableResponse();
      }
    }
    // The library swaps the record for a new one in the same request, deleting the old record and
    // the earlier ids that went with it. They are read now so the new record can stand for them.
    const rotates = Boolean(priorSession?.session?.id) && changesTwoFactorState(path, priorSession);
    let rotatedFrom: SessionSnapshot | null = null;
    if (rotates && priorSession?.session?.id) {
      try {
        rotatedFrom = await options.sessionSnapshots.snapshotOf(priorSession.session.id);
      } catch (error) {
        options.log.error({ ...describeError(error), path }, "auth_session_snapshot_failed");
        return temporarilyUnavailableResponse();
      }
    }
    // The passkey rules run before the plugin does: the gate for making one, what to look at.
    const passkeyBefore = await passkeyPolicy.before(request, path);
    if (passkeyBefore?.kind === "answer") return passkeyBefore.response;
    const forwarded = passkeyBefore?.request ?? request;
    const enrolment = passkeyBefore?.enrolment ?? null;
    let response = await options.oidcSessions.runTokenRequest(authorizationCode, () =>
      options.auth.handler(forwarded),
    );
    response = withSessionDataClearedOnLogout(response, path);
    const priorSubjectId = priorSession?.user?.id;
    const priorSessionId = priorSession?.session?.id;
    if (response.ok && priorSubjectId) {
      const userId = priorSubjectId;
      const settle = (job: SecurityEffectJob, attempt?: () => Promise<void>) =>
        options.durable.settle(path, job, attempt);
      // Better Auth has already committed each change below, so a failed side effect must not
      // become a 500 that hides the backup codes or drops the user's rotated session. Each one
      // is retried from the durable outbox instead.
      const notice = (kind: ChangeNoticeKind) => {
        void options.notices.notify({
          kind,
          userId,
          at: new Date(),
          userAgent: request.headers.get("user-agent"),
        });
      };
      if (path.endsWith("/sign-out") || path.endsWith("/oauth2/endsession")) {
        if (priorSessionId) {
          await Promise.all([
            settle({ kind: "publish_session_revoked", userId, sessionId: priorSessionId }),
            settle({ kind: "revoke_identity_sessions", userId, sessionIds: [priorSessionId] }),
          ]);
        }
      } else if (logoutSensitive) {
        const effects: Promise<void>[] = [];
        if (path.endsWith("/revoke-sessions")) {
          effects.push(settle({ kind: "publish_session_revoked", userId }));
        }
        if (path.endsWith("/change-password")) {
          effects.push(settle({ kind: "publish_credential_changed", userId }));
          notice("password_changed");
        }
        effects.push(settle({ kind: "revoke_subject_tokens", userId }));
        // A browser kept trusted for two-step verification must not outlive a password change or a
        // sign-out of other browsers: which browser a trust record belongs to is not recorded, so
        // all of them are asked for the code again.
        if (!path.endsWith("/reset-password")) {
          effects.push(settle({ kind: "revoke_trusted_devices", userId }));
        }
        await Promise.all(effects);
      } else if (rotates) {
        await settle({ kind: "revoke_trusted_devices", userId });
        // The other browsers are ended once the new record has taken over (below): the products
        // this browser signed in to are told apart from them by the new record's id.
        notice(path.endsWith("/two-factor/disable") ? "two_factor_disabled" : "two_factor_enabled");
      } else if (path.endsWith("/two-factor/enable")) {
        // Enabling again on an account that already has two-step replaces its authenticator secret
        // and backup codes, so browsers trusted under the old ones are asked again. A first-time
        // enrolment is ended by its verification step instead.
        if (priorSession?.user?.twoFactorEnabled === true) {
          await settle({ kind: "revoke_trusted_devices", userId });
          notice("backup_codes_regenerated");
        }
      } else if (path.endsWith("/two-factor/generate-backup-codes")) {
        await settle({ kind: "revoke_trusted_devices", userId });
        notice("backup_codes_regenerated");
      }
    }
    if (
      response.ok &&
      (path.endsWith("/two-factor/verify-totp") || path.endsWith("/two-factor/verify-backup-code"))
    ) {
      // Fails safe: an unstamped session reads as password-only, so a relying party that needs
      // MFA asks the user to verify again. Never fail the response, the code was correct.
      await settleSecurityEffect(options.log, { path, effect: "stamp_mfa_completed" }, () =>
        stampMfaCompletedFromResponse(options.sessionStampStore, response),
      );
      if (completesTwoFactorChallenge(response)) {
        // The code answered a sign-in that began with the password, so the new session was signed
        // in with it too: recent-password checks and "signed in with" must see that.
        await settleSecurityEffect(options.log, { path, effect: "stamp_password_auth" }, () =>
          stampLastPasswordAuthFromSignInResponse(options.sessionStampStore, response),
        );
      }
    }
    response = await passkeyPolicy.after({ request, response, path, enrolment });
    // After every sign-in method has stamped the new record, and before the authorisation code is
    // bound to it, so the code is bound to the record that stays.
    response = await options.deviceSessions({ request, response, path, rotatedFrom });
    if (response.ok && priorSubjectId && priorSessionId && rotates) {
      await endOtherBrowsers({
        options,
        request,
        response,
        path,
        userId: priorSubjectId,
        replacedSessionId: priorSessionId,
      });
    }
    if (response.status < 400 && isSocialSignInPath(path)) {
      await settleSecurityEffect(options.log, { path, effect: "stamp_social_auth" }, () =>
        stampSocialAuthFromResponse(options.sessionStampStore, response),
      );
    }
    const issuedCode = await readAuthorizationCodeFromResponse(response, request.url);
    if (issuedCode) {
      // Fails closed: without a confirmed session the code must not be bound, so the client
      // gets an authorisation-server error instead of a code that no session owns.
      const codeSession = await options.auth.api
        .getSession({
          headers: headersWithResponseSessionCookie(request, response),
          query: { ...IDENTIFY_ONLY, disableCookieCache: true },
        })
        .catch((error: unknown) => {
          options.log.error({ ...describeError(error), path }, "auth_code_session_lookup_failed");
          return null;
        });
      const identitySessionId = codeSession?.session?.id;
      const subjectId = codeSession?.user?.id;
      if (!identitySessionId || !subjectId) {
        return createAuthorizationServerErrorResponse(response, request.url);
      }
      // After every stamp above, so a two-step verification in this same request counts.
      const refused = await options.issuedCodeGate({
        request,
        response,
        code: issuedCode,
        subject: { identitySessionId, subjectId },
      });
      if (refused) return refused;
      await options.oidcSessions.captureAuthorizationSession(response, identitySessionId);
    }
    return withLinkErrorCodeOnly(response, request.url);
  };
}

/**
 * A refused link (an expired or spent email link, a provider that said no) is sent to the
 * issuer's done page by the library's error address. The library also appends the provider's own
 * description; the address that reaches the browser keeps only the code, and only one the page
 * has words for, so no detail, token or text from a provider is carried on.
 */
function withLinkErrorCodeOnly(response: Response, requestUrl: string): Response {
  if (response.status < 300 || response.status >= 400) return response;
  const location = response.headers.get("location");
  if (!location) return response;
  let target: URL;
  try {
    target = new URL(location, requestUrl);
  } catch {
    return response;
  }
  if (target.pathname !== ACCOUNT_ACTION_DONE_PATH || !target.searchParams.has("error")) {
    return response;
  }
  // A link the issuer started names its provider and is read by the route that owns it.
  if (target.searchParams.has("provider")) return response;
  const code = knownLinkErrorCode(target.searchParams.get("error"));
  const clean = new URL(target.origin + target.pathname);
  clean.searchParams.set("error", code ?? "unknown");
  const headers = new Headers(response.headers);
  headers.set("location", clean.toString());
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export const TWO_FACTOR_REQUIRED_BY_POLICY = "TWO_FACTOR_REQUIRED_BY_POLICY";

function temporarilyUnavailableResponse(): Response {
  return Response.json(
    {
      code: "TEMPORARILY_UNAVAILABLE",
      message: "We couldn't complete that just now. Please try again in a moment.",
    },
    { status: 503, headers: { "Retry-After": "5" } },
  );
}

function twoFactorRequiredByPolicyResponse(): Response {
  return Response.json(
    {
      code: TWO_FACTOR_REQUIRED_BY_POLICY,
      message:
        "Two-step verification is required for your lax staff or organisation access, so it can't be turned off.",
    },
    { status: 403 },
  );
}

/** OAuth callbacks (`/callback/:provider`, `/oauth2/callback/:provider`) and ID-token social sign-in. */
function isSocialSignInPath(path: string): boolean {
  return /\/callback\/[^/]+$/.test(path) || path.endsWith("/sign-in/social");
}

/**
 * Disabling 2FA, or the first TOTP verification that enables it, rotates the
 * current session; sign-in and step-up verifications leave 2FA state alone.
 */
function changesTwoFactorState(
  path: string,
  priorSession: { user?: { twoFactorEnabled?: boolean | null | undefined } | null } | null,
): boolean {
  if (path.endsWith("/two-factor/disable")) return true;
  // Each verification that turns two-step on swaps the record while it is not on yet.
  const enrols =
    path.endsWith("/two-factor/verify-totp") || path.endsWith("/two-factor/verify-otp");
  return enrols && priorSession?.user?.twoFactorEnabled !== true;
}

/**
 * After turning two-step verification on or off: ends the person's other browsers and tells the
 * relying parties. This browser keeps its sign-in and its products, whichever id they signed in
 * under, because the new record that now stands for them is the one kept.
 */
async function endOtherBrowsers(input: {
  options: {
    auth: ReturnType<typeof createAuth>;
    durable: Pick<DurableSecurityEffects, "settle">;
    log: AuthRequestLogger;
  };
  request: Request;
  response: Response;
  path: string;
  userId: string;
  /** The id the browser had before the change: what is kept if the new record cannot be read. */
  replacedSessionId: string;
}): Promise<void> {
  const { options, request, response, path, userId, replacedSessionId } = input;
  const readNewRecord = () =>
    options.auth.api
      .getSession({
        headers: headersWithResponseSessionCookie(request, response),
        query: { ...IDENTIFY_ONLY, disableCookieCache: true },
      })
      .then((current) => current?.session?.id ?? null);
  let newSessionId: string | null = null;
  for (let attempt = 0; attempt < 2 && !newSessionId; attempt += 1) {
    newSessionId = await readNewRecord().catch(() => null);
  }
  if (!newSessionId) {
    options.log.error({ path, userId }, "auth_rotated_session_unreadable");
  }
  // Never skipped: a person who turns two-step on because of a suspicious sign-in must have every
  // other browser ended. When the new record cannot be read the deleted id is kept, which ends
  // this browser's sign-in too: safe, and the person signs in again.
  const keepSessionId = newSessionId ?? replacedSessionId;
  const settle = (job: SecurityEffectJob, attempt?: () => Promise<void>) =>
    options.durable.settle(path, job, attempt);
  // The job is the same on the first attempt and on every retry, and names the record to keep.
  // It is never run through Better Auth's `revokeOtherSessions` with the request's cookies: in a
  // sign-in that carries the hosted page's `oidc_login_prompt` cookie that call answers with a
  // redirect (an error to the caller) and ends every record of the person, the new one included.
  await Promise.all([
    settle({ kind: "end_other_identity_sessions", userId, keepSessionId }),
    settle({ kind: "publish_credential_changed", userId }),
    settle({ kind: "revoke_tokens_except_session", userId, keepSessionId }),
  ]);
}
