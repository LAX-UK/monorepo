import { createHash, randomBytes } from "node:crypto";
import { LEGAL_ENTITIES, type LegalEntity } from "@auction/accounting-domain";
import {
  type Clock,
  type ZohoBooksConfig,
  ZohoBooksConfigError,
  type ZohoBooksTokenSealer,
  type ZohoLogger,
  type ZohoTransport,
  assertArtOrganisationConnectable,
  parseJson,
  sendWithTimeout,
} from "@auction/accounting-zoho-books";
import type { ZohoConnectionRegistry } from "./zoho-connection-registry.js";
import type { ZohoOAuthStateStore } from "./zoho-oauth-state-store.js";

/** How long a connect request stays valid: the time to sign in at Zoho and approve. */
export const ZOHO_CONNECT_STATE_TTL_SECONDS = 600;

/**
 * What staff grant the platform: documents, contacts and payments of the one organisation, and the
 * organisation list used to check the id. Nothing for CRM, inventory or users.
 */
export const ZOHO_BOOKS_CONNECT_SCOPES: readonly string[] = [
  "ZohoBooks.contacts.ALL",
  "ZohoBooks.invoices.ALL",
  "ZohoBooks.creditnotes.ALL",
  "ZohoBooks.customerpayments.ALL",
  "ZohoBooks.bills.ALL",
  "ZohoBooks.vendorpayments.ALL",
  "ZohoBooks.settings.READ",
  "ZohoBooks.accountants.READ",
];

/** A Books organisation id is digits, never starting with 0 (the parsers refuse anything else). */
const ORGANISATION_ID = /^[1-9][0-9]{5,20}$/;

/** Why a connect did not finish. A fixed code: nothing Zoho sent is ever kept in it. */
export type ZohoConnectFailure =
  | "invalid_request"
  | "protected_organization"
  | "invalid_state"
  | "authorisation_refused"
  | "organisation_not_available"
  | "zoho_unavailable"
  | "store_unavailable";

export type ZohoConnectResult =
  | {
      readonly ok: true;
      readonly organizationId: string;
      readonly organizationName: string;
      readonly entity: LegalEntity;
      /** Other organisations that were connected for the same entity and are now gone. */
      readonly replacedOrganizationIds: readonly string[];
    }
  | { readonly ok: false; readonly code: ZohoConnectFailure };

export interface ZohoBooksConnectDeps {
  readonly config: ZohoBooksConfig;
  /** Where Zoho sends the person back: our own page, registered with the Zoho client. */
  readonly redirectUri: string;
  /** `APP_ENV` of this process. */
  readonly appEnv: string | undefined;
  readonly sealer: ZohoBooksTokenSealer;
  readonly transport: ZohoTransport;
  readonly clock: Clock;
  readonly states: ZohoOAuthStateStore;
  readonly registry: ZohoConnectionRegistry;
  readonly logger: ZohoLogger;
  /** Overridable so tests can fix the `state`; the default is 32 random bytes. */
  readonly newState?: () => string;
  /** Overridable so tests can fix the PKCE verifier; the default is 32 random bytes, base64url. */
  readonly newCodeVerifier?: () => string;
}

/**
 * Staff connect one Books organisation to one legal entity (authorisation-code grant on the EU
 * accounts server). The flow, in order:
 *
 *  1. `buildConsentUrl`: refuses the Art organisation unless this is production and the entity is
 *     London Art Exchange, then stores a single-use, ten-minute `state` bound to the signed-in
 *     person, their sign-in session, the organisation and the entity, with a PKCE verifier that
 *     never leaves the server (Zoho gets only its S256 challenge).
 *  2. `complete`: takes the `state` (once), checks it is the same person in the same session, and
 *     runs the Art check again, all before the code is exchanged (with the verifier). The code is exchanged only on the configured
 *     accounts host. The organisation must be in the list Zoho returns for that authorisation, and
 *     only then is the refresh token sealed and stored. The access token is never stored.
 *
 * Tokens, codes and states are never logged or put in an error: every failure is a fixed code.
 */
export class ZohoBooksConnectService {
  constructor(private readonly deps: ZohoBooksConnectDeps) {}

  async buildConsentUrl(input: {
    userId: string;
    sessionId: string;
    organizationId: string;
    entity: string;
  }): Promise<{ ok: true; url: string } | { ok: false; code: ZohoConnectFailure }> {
    const actor = { actorUserId: input.userId };
    const request = readRequest(input.organizationId, input.entity);
    if (!request) return this.refuse("zoho_books.connect_refused", "invalid_request", actor);
    const subject = { ...actor, ...request };
    if (!this.artCheckPasses(request.organizationId, request.entity)) {
      return this.refuse("zoho_books.connect_refused", "protected_organization", subject);
    }
    const { config, redirectUri, states } = this.deps;
    const state = (this.deps.newState ?? defaultState)();
    const codeVerifier = (this.deps.newCodeVerifier ?? defaultCodeVerifier)();
    try {
      await states.put(
        state,
        { userId: input.userId, sessionId: input.sessionId, codeVerifier, ...request },
        ZOHO_CONNECT_STATE_TTL_SECONDS,
      );
    } catch {
      return this.refuse("zoho_books.connect_refused", "store_unavailable", subject);
    }
    const url = new URL(`${config.accountsBaseUrl}/oauth/v2/auth`);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: config.clientId,
      scope: ZOHO_BOOKS_CONNECT_SCOPES.join(","),
      redirect_uri: redirectUri,
      access_type: "offline",
      prompt: "consent",
      code_challenge: codeChallenge(codeVerifier),
      code_challenge_method: "S256",
      state,
    }).toString();
    this.deps.logger.log("info", "zoho_books.connect_started", subject);
    return { ok: true, url: url.toString() };
  }

  async complete(input: {
    userId: string;
    sessionId: string;
    state: string;
    code: string;
  }): Promise<ZohoConnectResult> {
    const actor = { actorUserId: input.userId };
    if (input.state === "" || input.code === "") {
      return this.refuse("zoho_books.connect_failed", "invalid_request", actor);
    }
    let intent: Awaited<ReturnType<ZohoOAuthStateStore["take"]>>;
    try {
      intent = await this.deps.states.take(input.state);
    } catch {
      return this.refuse("zoho_books.connect_failed", "store_unavailable", actor);
    }
    // Same person, same sign-in session, who asked: a link followed by someone else (or from
    // another session of the same person), or an expired or reused state, ends here.
    if (!intent || intent.userId !== input.userId || intent.sessionId !== input.sessionId) {
      return this.refuse("zoho_books.connect_failed", "invalid_state", actor);
    }
    const { organizationId, entity } = intent;
    const subject = { ...actor, organizationId, entity };
    if (!this.artCheckPasses(organizationId, entity)) {
      return this.refuse("zoho_books.connect_failed", "protected_organization", subject);
    }

    const grant = await this.exchangeCode(input.code, intent.codeVerifier);
    if (!grant.ok) return this.refuse("zoho_books.connect_failed", grant.code, subject);

    const organisation = await this.findOrganisation(grant.accessToken, organizationId);
    if (!organisation.ok) {
      return this.refuse("zoho_books.connect_failed", organisation.code, subject);
    }

    let replacedOrganizationIds: readonly string[];
    try {
      const stored = await this.deps.registry.connect({
        organizationId,
        organizationName: organisation.name,
        legalEntity: entity,
        connectedByUserId: intent.userId,
        refreshTokenSealed: this.deps.sealer.seal(grant.refreshToken),
      });
      replacedOrganizationIds = stored.replacedOrganizationIds;
    } catch {
      return this.refuse("zoho_books.connect_failed", "store_unavailable", subject);
    }
    this.deps.logger.log("info", "zoho_books.connected", { ...subject, replacedOrganizationIds });
    return {
      ok: true,
      organizationId,
      organizationName: organisation.name,
      entity,
      replacedOrganizationIds,
    };
  }

  async disconnect(input: {
    organizationId: string;
    actorUserId: string;
  }): Promise<{ ok: boolean; removed: boolean }> {
    const subject = { actorUserId: input.actorUserId, organizationId: input.organizationId };
    try {
      const removed = await this.deps.registry.disconnect(input.organizationId);
      this.deps.logger.log("info", "zoho_books.disconnected", { ...subject, removed });
      return { ok: true, removed };
    } catch {
      this.deps.logger.log("error", "zoho_books.disconnect_failed", subject);
      return { ok: false, removed: false };
    }
  }

  /** True when the Art rules allow this organisation for this entity on this process. */
  private artCheckPasses(organizationId: string, entity: LegalEntity): boolean {
    try {
      assertArtOrganisationConnectable(this.deps.appEnv, organizationId, entity);
      return true;
    } catch (error) {
      if (error instanceof ZohoBooksConfigError) return false;
      throw error;
    }
  }

  private async exchangeCode(
    code: string,
    codeVerifier: string,
  ): Promise<
    | { ok: true; accessToken: string; refreshToken: string }
    | { ok: false; code: ZohoConnectFailure }
  > {
    const { config, redirectUri } = this.deps;
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.clientSecret.reveal(),
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
      code,
    }).toString();
    const reply = await this.send({
      method: "POST",
      url: `${config.accountsBaseUrl}/oauth/v2/token`,
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json",
      },
      body,
    });
    if (!reply) return { ok: false, code: "zoho_unavailable" };
    if (reply.status >= 500 || reply.status === 429) return { ok: false, code: "zoho_unavailable" };
    const payload = asRecord(reply.value);
    const accessToken = payload?.access_token;
    const refreshToken = payload?.refresh_token;
    if (
      reply.status !== 200 ||
      typeof accessToken !== "string" ||
      accessToken === "" ||
      typeof refreshToken !== "string" ||
      refreshToken === ""
    ) {
      // Includes Zoho's `{"error":"invalid_code"}` and a reply with no refresh token (the person
      // did not grant offline access): nothing is stored.
      return { ok: false, code: "authorisation_refused" };
    }
    return { ok: true, accessToken, refreshToken };
  }

  private async findOrganisation(
    accessToken: string,
    organizationId: string,
  ): Promise<{ ok: true; name: string } | { ok: false; code: ZohoConnectFailure }> {
    const reply = await this.send({
      method: "GET",
      url: `${this.deps.config.apiBaseUrl}/organizations`,
      headers: { authorization: `Zoho-oauthtoken ${accessToken}`, accept: "application/json" },
    });
    if (!reply || reply.status >= 500 || reply.status === 429) {
      return { ok: false, code: "zoho_unavailable" };
    }
    const list = asRecord(reply.value)?.organizations;
    if (reply.status !== 200 || !Array.isArray(list)) {
      return { ok: false, code: "organisation_not_available" };
    }
    for (const item of list) {
      const organisation = asRecord(item);
      if (organisation?.organization_id === organizationId) {
        const name = organisation.name;
        return {
          ok: true,
          name: typeof name === "string" && name.trim() ? name.trim() : organizationId,
        };
      }
    }
    return { ok: false, code: "organisation_not_available" };
  }

  /** One request, no retry, no redirect following; null when it could not be completed. */
  private async send(
    request: Parameters<typeof sendWithTimeout>[1],
  ): Promise<{ status: number; value: unknown } | null> {
    const { config, clock, transport } = this.deps;
    try {
      const response = await sendWithTimeout(
        { transport, clock },
        request,
        config.requestTimeoutMs,
        config.maxResponseBytes,
      );
      const parsed = parseJson(response.body);
      return { status: response.status, value: parsed.ok ? parsed.value : null };
    } catch {
      return null;
    }
  }

  private refuse(
    event: string,
    code: ZohoConnectFailure,
    subject: Readonly<Record<string, unknown>> = {},
  ): { ok: false; code: ZohoConnectFailure } {
    this.deps.logger.log("warn", event, { ...subject, code });
    return { ok: false, code };
  }
}

function readRequest(
  organizationId: string,
  entity: string,
): { organizationId: string; entity: LegalEntity } | null {
  const id = organizationId.trim();
  if (!ORGANISATION_ID.test(id)) return null;
  const match = LEGAL_ENTITIES.find((candidate) => candidate === entity);
  return match ? { organizationId: id, entity: match } : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function defaultState(): string {
  return randomBytes(32).toString("hex");
}

function defaultCodeVerifier(): string {
  return randomBytes(32).toString("base64url");
}

/** The PKCE S256 challenge: the unpadded base64url SHA-256 of the verifier (RFC 7636). */
export function codeChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}
