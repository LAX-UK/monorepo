import { randomUUID } from "node:crypto";
import { type AuthDatabase, type AuthPorts, createAuth } from "@auction/auth";
import { createIdentityAuthPorts, createIdentityDb } from "@auction/identity-db";
import { identityAccessMarker, oauthApplication, session, user } from "@auction/identity-db/schema";
import { and, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { afterAll, describe, expect, it, vi } from "vitest";
import { buildDrizzleDatabase } from "../infrastructure/build-drizzle-database.js";
import { DrizzleSessionExpiryClamp } from "../infrastructure/drizzle-session-expiry-clamp.js";
import { DrizzleOidcRpSessionRepository } from "../infrastructure/oidc-session-adapters.js";
import {
  createDrizzleTwoFactorEnrolmentReader,
  createTwoFactorAuthorizeGate,
  createTwoFactorAuthorizeGateMiddleware,
} from "../infrastructure/two-factor-authorize-gate.middleware.js";
import { createOidcClientPolicyMiddleware } from "../middleware/oidc-client-policy.js";
import { DurableSecurityEffects } from "../services/durable-security-effects.js";
import { InMemorySecurityEffectOutbox } from "../services/durable-security-effects.test-util.js";
import { createTwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import { completesTwoFactorChallenge } from "./better-auth-session-cookies.js";
import { createAuthRequestHandler } from "./create-auth-request-handler.js";
import { createDeviceSessions, createSessionSnapshots } from "./create-device-sessions.js";
import {
  createBetterAuthAuthorizationRequestStore,
  createIssuedAuthorizationCodeGate,
} from "./issued-authorization-code-gate.js";

/**
 * A staff member the staff policy makes enrol in two-step verification in the middle of a sign-in
 * to a product: the real Better Auth issuer, the real request handler, device sessions and
 * session lifetime limits, over Postgres. Enrolling must end the person's other browsers and
 * leave this one signed in, so the same authorize request still gets its code.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const BASE = "http://localhost:3001";
const CLIENT_ID = "lax-bid-web";
const REDIRECT_URI = "https://test.lax.bid/api/auth/callback/lax-bid-web";
const PASSWORD = "a-password-123";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

describe.skipIf(!DATABASE_URL)("forced two-step enrolment in the middle of a staff sign-in", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
  const userIds: string[] = [];
  /** The redirect addresses the client row held before this file added its own, or null if it made the row. */
  let clientRedirectUrlsBefore: string | null | undefined;

  afterAll(async () => {
    if (!db) return;
    for (const id of userIds) await db.delete(user).where(eq(user.id, id));
    if (clientRedirectUrlsBefore === null) {
      await db.delete(oauthApplication).where(eq(oauthApplication.clientId, CLIENT_ID));
    } else if (clientRedirectUrlsBefore !== undefined) {
      await db
        .update(oauthApplication)
        .set({ redirectUrls: clientRedirectUrlsBefore })
        .where(eq(oauthApplication.clientId, CLIENT_ID));
    }
  });

  /** The registered client's row (seeded by the migrations, or made here) must accept this test's callback. */
  async function registerRedirectUri(database: NonNullable<typeof db>, now: Date) {
    const [row] = await database
      .select({ redirectUrls: oauthApplication.redirectUrls })
      .from(oauthApplication)
      .where(eq(oauthApplication.clientId, CLIENT_ID))
      .limit(1);
    if (!row) {
      await database.insert(oauthApplication).values({
        id: `${CLIENT_ID}-forced-enrol-app`,
        clientId: CLIENT_ID,
        name: "LAX Bid test client",
        redirectUrls: REDIRECT_URI,
        type: "web",
        disabled: false,
        createdAt: now,
        updatedAt: now,
      });
      clientRedirectUrlsBefore ??= null;
      return;
    }
    if (row.redirectUrls?.split(",").includes(REDIRECT_URI)) return;
    clientRedirectUrlsBefore ??= row.redirectUrls ?? "";
    await database
      .update(oauthApplication)
      .set({ redirectUrls: [row.redirectUrls, REDIRECT_URI].filter(Boolean).join(",") })
      .where(eq(oauthApplication.clientId, CLIENT_ID));
  }

  async function issuer(options: { failFirstRemoval?: boolean } = {}) {
    if (!db) throw new Error("DATABASE_URL is required");
    const identityPorts = createIdentityAuthPorts(db);
    const policyStore = {
      readSubjectPolicyInputs: async () => ({
        markers: [{ kind: "staff" as const, product: "bid" as const }],
        policies: [{ scope: "staff" as const, required: true }],
      }),
    };
    const ports: AuthPorts = {
      ...identityPorts,
      email: undefined,
      credentialEmail: { send: async () => undefined },
      sms: undefined,
      events: undefined,
      securityNotices: { notify: async () => undefined },
      twoFactorPolicyStore: { ...identityPorts.twoFactorPolicyStore, ...policyStore },
    };
    const auth = createAuth({
      database: buildDrizzleDatabase(db) as unknown as AuthDatabase,
      ports,
      secret: "forced-enrolment-test-secret-0123456789",
      baseURL: BASE,
      issuerURL: BASE,
      trustedOrigins: [BASE],
      allowInsecureCookies: true,
      sessionExpiry: new DrizzleSessionExpiryClamp(db),
    });
    const context = await (
      auth as unknown as {
        $context: Promise<{
          internalAdapter: {
            createUser(data: unknown): Promise<{ id: string }>;
            createAccount(data: unknown): Promise<unknown>;
          };
          password: { hash(value: string): Promise<string> };
        }>;
      }
    ).$context;
    const now = new Date();
    await registerRedirectUri(db, now);
    const email = `forced-${randomUUID()}@example.test`;
    const person = await context.internalAdapter.createUser({
      email,
      name: "Staff",
      emailVerified: true,
    });
    userIds.push(person.id);
    await context.internalAdapter.createAccount({
      userId: person.id,
      providerId: "credential",
      accountId: person.id,
      password: await context.password.hash(PASSWORD),
    });
    await db
      .insert(identityAccessMarker)
      .values({ subjectId: person.id, kind: "staff", product: "bid" });

    const readRequirement = createTwoFactorRequirementReader(policyStore);
    const gate = createTwoFactorAuthorizeGate({
      sessions: new DrizzleOidcRpSessionRepository(db),
      readRequirement,
      readEnrolment: createDrizzleTwoFactorEnrolmentReader(db),
      issuerOrigin: BASE,
    });
    const log = { warn: vi.fn(), error: vi.fn() };
    let clock = new Date();
    const outbox = new InMemorySecurityEffectOutbox();
    let failuresLeft = options.failFirstRemoval ? 1 : 0;
    const removeOtherSessions = vi.fn(async (subjectId: string, keepSessionId: string) => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("database unavailable");
      }
      const removed = await db
        .delete(session)
        .where(and(eq(session.userId, subjectId), ne(session.id, keepSessionId)))
        .returning({ id: session.id });
      return removed.map((row) => row.id);
    });
    const durable = new DurableSecurityEffects(
      outbox,
      {
        operations: { removeOtherSessions },
        logout: {
          revokeIdentitySessions: vi.fn(async () => undefined),
          revokeSubject: vi.fn(async () => undefined),
          revokeSubjectExceptIdentitySession: vi.fn(async () => undefined),
        },
        trustedDevices: { revokeAll: vi.fn(async () => 0) },
        events: { publish: vi.fn(async () => undefined) },
        notices: { deliver: vi.fn(async () => undefined) },
        email: { enqueue: vi.fn(async () => undefined) },
      } as never,
      log,
      () => clock,
    );
    const handler = createAuthRequestHandler({
      log,
      durable,
      notices: { notify: vi.fn(async () => undefined) },
      sessionStampStore: ports.sessionStampStore,
      readTwoFactorRequirement: readRequirement,
      auth,
      deviceSessions: createDeviceSessions({
        db,
        auth,
        durable,
        activity: { record: vi.fn(async () => undefined) },
        secrets: { deviceMarker: "m".repeat(32), issuer: "issuer-secret-0123456789" },
        log,
      }),
      sessionSnapshots: createSessionSnapshots(db),
      oidcSessions: {
        runTokenRequest: async (_code, operation) => operation(),
        captureAuthorizationSession: vi.fn(async () => undefined),
      },
      issuedCodeGate: createIssuedAuthorizationCodeGate({
        gate,
        requests: createBetterAuthAuthorizationRequestStore(auth),
        log,
      }),
    });
    const app = new Hono();
    app.use("/api/auth/*", createOidcClientPolicyMiddleware());
    app.use("/api/auth/*", createTwoFactorAuthorizeGateMiddleware({ auth, gate }));
    app.all("/api/auth/*", (c) => handler(c.req.raw));

    const newBrowser = () => {
      const jar = new Map<string, string>();
      const send = async (url: string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers);
        headers.set("origin", BASE);
        if (jar.size > 0) {
          headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
        }
        const response = await app.request(url, { ...init, headers });
        for (const setCookie of response.headers.getSetCookie()) {
          const [pair = ""] = setCookie.split(";");
          const separator = pair.indexOf("=");
          const name = pair.slice(0, separator);
          const value = pair.slice(separator + 1);
          if (!value || /max-age=0/i.test(setCookie)) jar.delete(name);
          else jar.set(name, value);
        }
        return response;
      };
      const json = (path: string, body: unknown) =>
        send(`${BASE}/api/auth/${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      return { send, json, jar };
    };
    return {
      person,
      email,
      log,
      durable,
      outbox,
      removeOtherSessions,
      advance: (ms: number) => {
        clock = new Date(clock.getTime() + ms);
      },
      newBrowser,
    };
  }

  const authorizeUrl = () =>
    `${BASE}/api/auth/oauth2/authorize?${new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: "openid profile email",
      state: "st",
      nonce: "n-1",
      code_challenge: CODE_CHALLENGE,
      code_challenge_method: "S256",
    })}`;

  async function currentTotp(totpUri: string): Promise<string> {
    const { createOTP } = await import("@better-auth/utils/otp");
    const { base32 } = await import("@better-auth/utils/base32");
    const encoded = new URL(totpUri).searchParams.get("secret") ?? "";
    return createOTP(new TextDecoder().decode(base32.decode(encoded))).totp();
  }

  /** The code an authorize response sends the browser back with, by redirect or fetch answer. */
  async function authorizationCodeOf(response: Response): Promise<string | null> {
    const location = response.headers.get("location");
    if (location) return new URL(location, BASE).searchParams.get("code");
    const body = (await response.json()) as { url?: string; redirectURI?: string };
    const next = body.url ?? body.redirectURI;
    return next ? new URL(next, BASE).searchParams.get("code") : null;
  }

  async function sessionIdsOf(userId: string): Promise<string[]> {
    if (!db) return [];
    const rows = await db
      .select({ id: session.id })
      .from(session)
      .where(eq(session.userId, userId));
    return rows.map((row) => row.id);
  }

  /** Signs in from another browser, then enrols from this one in the middle of an authorize. */
  async function enrol(h: Awaited<ReturnType<typeof issuer>>) {
    const other = h.newBrowser();
    await other.json("sign-in/email", { email: h.email, password: PASSWORD });
    const otherSessionIds = await sessionIdsOf(h.person.id);

    const browser = h.newBrowser();
    await browser.send(authorizeUrl());
    await browser.json("sign-in/email", { email: h.email, password: PASSWORD });
    const enable = await browser.json("two-factor/enable", { password: PASSWORD });
    const { totpURI } = (await enable.json()) as { totpURI: string };
    const verified = await browser.json("two-factor/verify-totp", {
      code: await currentTotp(totpURI),
    });
    return { browser, other, otherSessionIds, verified, totpURI };
  }

  it("keeps the new session, ends the other browser, and the same authorize gets its code", async () => {
    const h = await issuer();
    const { browser, otherSessionIds, verified } = await enrol(h);

    expect(verified.status).toBe(200);
    const remaining = await sessionIdsOf(h.person.id);
    expect(h.log.error.mock.calls.map((call) => call[1])).toEqual([]);
    expect(remaining).toHaveLength(1);
    for (const id of otherSessionIds) expect(remaining).not.toContain(id);

    expect(await authorizationCodeOf(await browser.send(authorizeUrl()))).toBeTruthy();
  });

  it("keeps the new session when the first attempt fails and the retry runs", async () => {
    const h = await issuer({ failFirstRemoval: true });
    const { browser, otherSessionIds, verified } = await enrol(h);

    expect(verified.status).toBe(200);
    // The other browser is still signed in: the failed attempt left everything as it was.
    const before = await sessionIdsOf(h.person.id);
    const kept = before.find((id) => !otherSessionIds.includes(id));
    expect(before).toHaveLength(2);
    expect(h.outbox.rows).toHaveLength(1);
    h.advance(10_000);
    await h.durable.drain();

    const remaining = await sessionIdsOf(h.person.id);
    expect(remaining).toEqual([kept]);
    for (const id of otherSessionIds) expect(remaining).not.toContain(id);
    expect(h.removeOtherSessions).toHaveBeenLastCalledWith(h.person.id, kept);
    expect(await authorizationCodeOf(await browser.send(authorizeUrl()))).toBeTruthy();
  });

  it("expires the challenge cookie only when the code answers a password sign-in", async () => {
    const h = await issuer();
    const { totpURI, verified } = await enrol(h);
    // Enrolment: no pending challenge, so nothing is expired.
    expect(verified.headers.getSetCookie().join("\n")).not.toMatch(
      /two_factor=;|two_factor=[^;]*;[^\n]*Max-Age=0/i,
    );

    const returning = h.newBrowser();
    const challenge = await returning.json("sign-in/email", { email: h.email, password: PASSWORD });
    expect(await challenge.json()).toMatchObject({ twoFactorRedirect: true });
    const answered = await returning.json("two-factor/verify-totp", {
      code: await currentTotp(totpURI),
    });

    expect(answered.status).toBe(200);
    expect(completesTwoFactorChallenge(answered)).toBe(true);
  });
});
