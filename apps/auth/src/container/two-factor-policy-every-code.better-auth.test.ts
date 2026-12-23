import { type AuthDatabase, createAuth } from "@auction/auth";
import { OIDC_ACR_SILVER } from "@auction/identity-contracts";
import { memoryAdapter } from "better-auth/adapters/memory";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import {
  createTwoFactorAuthorizeGate,
  createTwoFactorAuthorizeGateMiddleware,
} from "../infrastructure/two-factor-authorize-gate.middleware.js";
import { createOidcClientPolicyMiddleware } from "../middleware/oidc-client-policy.js";
import { createTwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import { createAuthRequestHandler } from "./create-auth-request-handler.js";
import {
  createBetterAuthAuthorizationRequestStore,
  createIssuedAuthorizationCodeGate,
} from "./issued-authorization-code-gate.js";

/**
 * The staff and organisation two-step policy must hold on every path that issues an authorisation
 * code, not only on a direct `GET /oauth2/authorize`. These tests run the real Better Auth issuer
 * (`createAuth`), the real client policy middleware, the real gate middleware and the real request
 * handler with its issued-code gate, mounted in the order the issuer mounts them.
 */
const BASE = "https://auth.test";
const CLIENT_ID = "lax-shop-admin";
const REDIRECT_URI = "https://test-shop-admin.lax.bid/api/auth/callback";
const PASSWORD = "a-password-123";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

type Rows = Record<string, Record<string, unknown>[]>;

async function issuer(options: { staffPolicy: { required: boolean } | null }) {
  const rows: Rows = {
    user: [],
    session: [],
    account: [],
    verification: [],
    twoFactor: [],
    jwks: [],
    oauthApplication: [],
    oauthAccessToken: [],
    oauthConsent: [],
  };
  const policy = { staff: options.staffPolicy };
  const policyStore = {
    readSubjectPolicyInputs: async () => ({
      markers: [{ kind: "staff" as const, product: "shop" as const }],
      policies: policy.staff ? [{ scope: "staff" as const, required: policy.staff.required }] : [],
    }),
  };
  const mfaCompletedSessions = new Set<string>();
  const passwordAuthSessions = new Set<string>();
  const effectFailures: string[] = [];
  const ports = {
    consentStore: { upsert: vi.fn(async (input) => input) },
    jwksStore: {
      getJwks: vi.fn(async () => []),
      getActiveSigningJwk: vi.fn(async () => null),
      createJwk: vi.fn(async (data) => ({ id: "kid-1", ...data })),
      getPublicJwks: vi.fn(async () => ({ keys: [] })),
      markKeyRetired: vi.fn(async () => undefined),
    },
    sessionStampStore: {
      stampPasswordAuth: vi.fn(async (token: string) => {
        const row = rows.session?.find((r) => r.token === token);
        if (row) passwordAuthSessions.add(String(row.id));
      }),
      stampMfaCompleted: vi.fn(async (token: string) => {
        const row = rows.session?.find((r) => r.token === token);
        if (row) mfaCompletedSessions.add(String(row.id));
      }),
      stampSocialAuth: vi.fn(async () => undefined),
      stampPasskeyAuth: vi.fn(async () => undefined),
    },
    subjectStatusReader: { isDisabledOrMerged: vi.fn(async () => false) },
    accountLinkReader: {
      countAccountsForUser: async () => 1,
      isEmailVerified: async () => true,
      findUserEmailProfile: async () => null,
    },
    phoneNumberStore: {
      purgeExpiredVerifications: vi.fn(async () => undefined),
      findPhoneNumber: vi.fn(async () => null),
      resetPhoneVerifiedIfNumberChanged: vi.fn(async () => undefined),
    },
    twoFactorPolicyStore: {
      ...policyStore,
      readTwoFactorEnabled: async (ids: string[]) => new Map(ids.map((id) => [id, false])),
      readPolicy: async () => null,
      writePolicy: async () => undefined,
      countCoverage: async () => ({ members: 0, enrolled: 0 }),
      readLastSignIn: async () => new Map(),
    },
    email: undefined,
    sms: undefined,
    securityNotices: { notify: async () => undefined },
    events: { publish: async () => undefined },
  };
  const auth = createAuth({
    database: memoryAdapter(rows) as unknown as AuthDatabase,
    ports: ports as never,
    secret: "test-secret-that-is-long-enough-for-better-auth",
    baseURL: BASE,
    issuerURL: BASE,
    trustedOrigins: [BASE],
    googleClientId: "google-client",
    googleClientSecret: "google-secret",
  });
  const context = await (
    auth as unknown as {
      $context: Promise<{
        adapter: { create(input: { model: string; data: unknown }): Promise<unknown> };
        internalAdapter: {
          createUser(data: unknown): Promise<{ id: string }>;
          createAccount(data: unknown): Promise<unknown>;
        };
        password: { hash(value: string): Promise<string> };
      }>;
    }
  ).$context;
  const now = new Date();
  await context.adapter.create({
    model: "oauthApplication",
    data: {
      clientId: CLIENT_ID,
      name: "LAX Shop Admin",
      clientSecret: "hashed-secret",
      redirectUrls: REDIRECT_URI,
      type: "web",
      disabled: false,
      createdAt: now,
      updatedAt: now,
    },
  });
  const person = await context.internalAdapter.createUser({
    id: "staff-1",
    email: "staff@example.com",
    name: "Staff",
    emailVerified: true,
  } as never);
  await context.internalAdapter.createAccount({
    userId: person.id,
    providerId: "credential",
    accountId: person.id,
    password: await context.password.hash(PASSWORD),
  } as never);

  const readRequirement = createTwoFactorRequirementReader(policyStore);
  const gate = createTwoFactorAuthorizeGate({
    sessions: {
      findIdentitySession: async (id) => {
        const row = rows.session?.find((session) => session.id === id);
        if (!row) return null;
        return {
          id,
          subjectId: String(row.userId),
          createdAt: new Date(String(row.createdAt)),
          lastPasswordAuthAt: new Date(String(row.createdAt)),
          mfaCompletedAt: mfaCompletedSessions.has(id) ? new Date() : null,
          socialAuthAt: null,
          lastStepUpAt: null,
        };
      },
    },
    readRequirement,
    readEnrolment: async (subjectId) => ({
      twoFactorEnabled: Boolean(rows.user?.find((row) => row.id === subjectId)?.twoFactorEnabled),
      canEnrolTotp: Boolean(
        rows.account?.some((row) => row.userId === subjectId && row.providerId === "credential"),
      ),
    }),
    issuerOrigin: BASE,
  });
  const log = { warn: vi.fn(), error: vi.fn() };
  const captureAuthorizationSession = vi.fn(async () => undefined);
  const handler = createAuthRequestHandler({
    log,
    durable: {
      // Runs the first attempt like the durable outbox does; a failure is queued, never thrown.
      settle: async (
        _path: string,
        job: { kind: string; keepSessionId?: string; userId: string },
        attempt?: () => Promise<void>,
      ) => {
        try {
          await attempt?.();
        } catch {
          effectFailures.push(job.kind);
          return;
        }
        if (job.kind === "end_other_identity_sessions") {
          rows.session = (rows.session ?? []).filter(
            (row) => row.id === job.keepSessionId || row.userId !== job.userId,
          );
        }
      },
    },
    notices: { notify: vi.fn(async () => undefined) },
    sessionStampStore: ports.sessionStampStore,
    readTwoFactorRequirement: readRequirement,
    auth,
    deviceSessions: async ({ response }) => response,
    sessionSnapshots: { snapshotOf: async () => null },
    oidcSessions: {
      runTokenRequest: async (_code, operation) => operation(),
      captureAuthorizationSession,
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
  const signIn = (extraHeaders: Record<string, string> = {}) =>
    send(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", ...extraHeaders },
      body: JSON.stringify({ email: "staff@example.com", password: PASSWORD }),
    });
  const issuedCodeRows = () =>
    (rows.verification ?? []).filter((row) => String(row.value).includes(`"${CLIENT_ID}"`));
  return {
    send,
    signIn,
    jar,
    policy,
    mfaCompletedSessions,
    passwordAuthSessions,
    effectFailures,
    rows,
    issuedCodeRows,
    captureAuthorizationSession,
    auth,
  };
}

function authorizeUrl(extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: "openid profile email",
    state: "st",
    nonce: "n-1",
    code_challenge: CODE_CHALLENGE,
    code_challenge_method: "S256",
    ...extra,
  });
  return `${BASE}/api/auth/oauth2/authorize?${params}`;
}

/** Where a response sends the browser: its Location, or the `url`/`redirectURI` a fetch gets. */
async function target(response: Response): Promise<URL> {
  const location = response.headers.get("location");
  if (location) return new URL(location, BASE);
  const body = (await response.clone().json()) as { url?: string; redirectURI?: string };
  const next = body.url ?? body.redirectURI;
  if (!next) throw new Error(`no redirect in ${response.status} ${JSON.stringify(body)}`);
  return new URL(next, BASE);
}

async function expectNoCode(response: Response) {
  const location = response.headers.get("location");
  if (location) expect(location).not.toMatch(/[?&]code=/);
  else {
    expect(JSON.stringify(await response.clone().json())).not.toMatch(/[?&]code=/);
  }
}

/** The current code for the authenticator secret in a set-up link (its secret is base32). */
async function currentTotp(totpUri: string): Promise<string> {
  const { createOTP } = await import("@better-auth/utils/otp");
  const { base32 } = await import("@better-auth/utils/base32");
  const encoded = new URL(totpUri).searchParams.get("secret") ?? "";
  return createOTP(new TextDecoder().decode(base32.decode(encoded))).totp();
}

const STAFF_REQUIRED = { staffPolicy: { required: true } };

describe("issuer storage settings", () => {
  it("keeps verification identifiers as written, which revoking trusted browsers relies on", async () => {
    const { auth } = await issuer(STAFF_REQUIRED);
    const context = await (auth as unknown as { $context: Promise<{ options: object }> }).$context;
    const verification = (context.options as { verification?: { storeIdentifier?: unknown } })
      .verification;
    expect(verification?.storeIdentifier).toBeUndefined();
  });
});

describe("issuer storage settings", () => {
  it("keeps verification identifiers as written, which revoking trusted browsers relies on", async () => {
    const { auth } = await issuer(STAFF_REQUIRED);
    const context = await (auth as unknown as { $context: Promise<{ options: object }> }).$context;
    const verification = (context.options as { verification?: { storeIdentifier?: unknown } })
      .verification;
    expect(verification?.storeIdentifier).toBeUndefined();
  });
});

describe("two-step policy on every path that issues an authorisation code", () => {
  it("sends a staff member to setup on a direct authorize, without a code", async () => {
    const issuerUnderTest = await issuer(STAFF_REQUIRED);
    await issuerUnderTest.signIn();

    const response = await issuerUnderTest.send(authorizeUrl());

    await expectNoCode(response);
    const next = await target(response);
    expect(next.pathname).toBe("/two-factor/setup");
    expect(next.searchParams.get("required_by")).toBe("staff");
  });

  it("does not issue a code when authorize resumes after the first password sign-in", async () => {
    const issuerUnderTest = await issuer(STAFF_REQUIRED);

    const start = await issuerUnderTest.send(authorizeUrl());
    expect((await target(start)).pathname).toBe("/login");
    expect(issuerUnderTest.jar.has("oidc_login_prompt")).toBe(true);

    const signedIn = await issuerUnderTest.signIn();

    expect(signedIn.status).toBeLessThan(400);
    await expectNoCode(signedIn);
    const next = await target(signedIn);
    expect(next.origin).toBe(BASE);
    expect(next.pathname).toBe("/two-factor/setup");
    expect(next.searchParams.get("required_by")).toBe("staff");
    // The setup page returns to the same authorize request once two-step verification is done.
    expect(next.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(next.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(next.searchParams.get("code_challenge")).toBe(CODE_CHALLENGE);
    expect(next.searchParams.get("state")).toBe("st");
    // The person stays signed in, so the setup page can enrol them.
    expect([...issuerUnderTest.jar.keys()].some((name) => name.includes("session_token"))).toBe(
      true,
    );
    // The code Better Auth made is discarded and was never bound to a session.
    expect(issuerUnderTest.issuedCodeRows()).toHaveLength(0);
    expect(issuerUnderTest.captureAuthorizationSession).not.toHaveBeenCalled();
  });

  it("does not issue a code to the hosted page's fetch of the sign-in either", async () => {
    const issuerUnderTest = await issuer(STAFF_REQUIRED);
    await issuerUnderTest.send(authorizeUrl());

    const signedIn = await issuerUnderTest.signIn({ "sec-fetch-mode": "cors" });

    expect(signedIn.status).toBe(200);
    await expectNoCode(signedIn);
    const next = await target(signedIn);
    expect(next.pathname).toBe("/two-factor/setup");
    expect(next.searchParams.get("required_by")).toBe("staff");
    expect(issuerUnderTest.issuedCodeRows()).toHaveLength(0);
  });

  it("answers prompt=none with a silver acr request with interaction_required, not a code", async () => {
    const issuerUnderTest = await issuer(STAFF_REQUIRED);
    await issuerUnderTest.signIn();

    const response = await issuerUnderTest.send(
      authorizeUrl({ prompt: "none", acr_values: OIDC_ACR_SILVER }),
    );

    await expectNoCode(response);
    const next = await target(response);
    expect(next.origin + next.pathname).toBe(REDIRECT_URI);
    expect(next.searchParams.get("error")).toBe("interaction_required");
    expect(next.searchParams.get("state")).toBe("st");
  });

  it("gates the consent continuation too", async () => {
    // Authorize while the requirement is off, so Better Auth shows its consent screen, then the
    // requirement is turned on before the person accepts.
    const issuerUnderTest = await issuer({ staffPolicy: { required: false } });
    await issuerUnderTest.signIn();
    const consentScreen = await issuerUnderTest.send(authorizeUrl({ prompt: "consent" }));
    expect(consentScreen.status).toBe(200);
    const [pending] = issuerUnderTest.issuedCodeRows();
    expect(String(pending?.value)).toContain('"requireConsent":true');
    issuerUnderTest.policy.staff = { required: true };

    const accepted = await issuerUnderTest.send(`${BASE}/api/auth/oauth2/consent`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accept: true, consent_code: String(pending?.identifier) }),
    });

    await expectNoCode(accepted);
    const next = await target(accepted);
    expect(next.pathname).toBe("/two-factor/setup");
    expect(next.searchParams.get("client_id")).toBe(CLIENT_ID);
    expect(next.searchParams.get("code_challenge")).toBe(CODE_CHALLENGE);
    expect(issuerUnderTest.issuedCodeRows()).toHaveLength(0);
  });

  it("issues the code once the session has completed two-step verification", async () => {
    const issuerUnderTest = await issuer(STAFF_REQUIRED);
    await issuerUnderTest.send(authorizeUrl());
    await issuerUnderTest.signIn();
    for (const session of issuerUnderTest.rows.session ?? []) {
      issuerUnderTest.mfaCompletedSessions.add(String(session.id));
    }

    const response = await issuerUnderTest.send(authorizeUrl());

    const next = await target(response);
    expect(next.origin + next.pathname).toBe(REDIRECT_URI);
    expect(next.searchParams.get("code")).toBeTruthy();
    expect(issuerUnderTest.captureAuthorizationSession).toHaveBeenCalledTimes(1);
  });

  describe("with the staff requirement switched off by an administrator", () => {
    const OPTIONAL = { staffPolicy: { required: false } };

    it("issues the code when authorize resumes after sign-in", async () => {
      const issuerUnderTest = await issuer(OPTIONAL);
      await issuerUnderTest.send(authorizeUrl());

      const signedIn = await issuerUnderTest.signIn();

      const next = await target(signedIn);
      expect(next.origin + next.pathname).toBe(REDIRECT_URI);
      expect(next.searchParams.get("code")).toBeTruthy();
      expect(issuerUnderTest.captureAuthorizationSession).toHaveBeenCalledTimes(1);
    });

    it("issues the code on a direct authorize", async () => {
      const issuerUnderTest = await issuer(OPTIONAL);
      await issuerUnderTest.signIn();

      const next = await target(await issuerUnderTest.send(authorizeUrl()));

      expect(next.origin + next.pathname).toBe(REDIRECT_URI);
      expect(next.searchParams.get("code")).toBeTruthy();
    });

    it("still refuses a silent silver request from a session without two-step verification", async () => {
      const issuerUnderTest = await issuer(OPTIONAL);
      await issuerUnderTest.signIn();

      const response = await issuerUnderTest.send(
        authorizeUrl({ prompt: "none", acr_values: OIDC_ACR_SILVER }),
      );

      await expectNoCode(response);
      expect((await target(response)).searchParams.get("error")).toBe("interaction_required");
    });
  });

  describe("forced two-step enrolment in the middle of a sign-in", () => {
    async function enrolWithSecret(issuerUnderTest: Awaited<ReturnType<typeof issuer>>) {
      await issuerUnderTest.signIn();
      const enable = await issuerUnderTest.send(`${BASE}/api/auth/two-factor/enable`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: PASSWORD }),
      });
      const { totpURI } = (await enable.json()) as { totpURI: string };
      await issuerUnderTest.send(`${BASE}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: await currentTotp(totpURI) }),
      });
      return totpURI;
    }

    async function enrol(issuerUnderTest: Awaited<ReturnType<typeof issuer>>) {
      await issuerUnderTest.send(authorizeUrl());
      const signedIn = await issuerUnderTest.signIn();
      expect((await target(signedIn)).pathname).toBe("/two-factor/setup");
      const enable = await issuerUnderTest.send(`${BASE}/api/auth/two-factor/enable`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: PASSWORD }),
      });
      const { totpURI } = (await enable.json()) as { totpURI: string };
      return issuerUnderTest.send(`${BASE}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: await currentTotp(totpURI) }),
      });
    }

    it("counts the new record as two-step verified, so the same authorize gets its code", async () => {
      const issuerUnderTest = await issuer(STAFF_REQUIRED);

      const verified = await enrol(issuerUnderTest);

      expect(verified.status).toBe(200);
      const [record] = issuerUnderTest.rows.session ?? [];
      expect(issuerUnderTest.mfaCompletedSessions.has(String(record?.id))).toBe(true);
      const next = await target(await issuerUnderTest.send(authorizeUrl()));
      expect(next.origin + next.pathname).toBe(REDIRECT_URI);
      expect(next.searchParams.get("code")).toBeTruthy();
      expect(issuerUnderTest.captureAuthorizationSession).toHaveBeenCalledTimes(1);
    });

    it("lets an enrolled staff member through authorize after password and authenticator code", async () => {
      const issuerUnderTest = await issuer(STAFF_REQUIRED);
      const enrolled = await enrolWithSecret(issuerUnderTest);
      issuerUnderTest.jar.clear();
      issuerUnderTest.mfaCompletedSessions.clear();

      await issuerUnderTest.send(authorizeUrl());
      const signedIn = await issuerUnderTest.signIn({ "sec-fetch-mode": "cors" });
      expect(await signedIn.json()).toMatchObject({ twoFactorRedirect: true });
      const verified = await issuerUnderTest.send(`${BASE}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: await currentTotp(enrolled) }),
      });
      expect(verified.status).toBe(200);

      const next = await target(await issuerUnderTest.send(authorizeUrl()));
      expect(next.origin + next.pathname).toBe(REDIRECT_URI);
      expect(next.searchParams.get("code")).toBeTruthy();
    });

    it.each([
      ["no Fetch-Metadata header", {}],
      ["a page navigation", { "sec-fetch-mode": "navigate" }],
    ])(
      "asks an enrolled person for the code when the sign-in carries %s, with no code issued",
      async (_label, headers) => {
        const issuerUnderTest = await issuer(STAFF_REQUIRED);
        const enrolled = await enrolWithSecret(issuerUnderTest);
        issuerUnderTest.jar.clear();
        issuerUnderTest.mfaCompletedSessions.clear();
        await issuerUnderTest.send(authorizeUrl());

        const signedIn = await issuerUnderTest.signIn(headers);

        expect(signedIn.headers.get("location")).toBeNull();
        expect(await signedIn.json()).toMatchObject({ twoFactorRedirect: true });
        expect(issuerUnderTest.issuedCodeRows()).toHaveLength(0);
        expect(issuerUnderTest.captureAuthorizationSession).not.toHaveBeenCalled();
        const verified = await issuerUnderTest.send(`${BASE}/api/auth/two-factor/verify-totp`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ code: await currentTotp(enrolled) }),
        });
        expect(verified.status).toBe(200);
        const next = await target(await issuerUnderTest.send(authorizeUrl()));
        expect(next.origin + next.pathname).toBe(REDIRECT_URI);
        expect(next.searchParams.get("code")).toBeTruthy();
      },
    );

    it("records the password as well as the code on the session that answers the challenge", async () => {
      const issuerUnderTest = await issuer(STAFF_REQUIRED);
      const enrolled = await enrolWithSecret(issuerUnderTest);
      issuerUnderTest.jar.clear();
      issuerUnderTest.passwordAuthSessions.clear();
      const before = (issuerUnderTest.rows.session ?? []).map((row) => String(row.id));
      await issuerUnderTest.signIn({ "sec-fetch-mode": "cors" });
      expect(issuerUnderTest.passwordAuthSessions.size).toBe(0);

      await issuerUnderTest.send(`${BASE}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code: await currentTotp(enrolled) }),
      });

      const created = (issuerUnderTest.rows.session ?? [])
        .map((row) => String(row.id))
        .filter((id) => !before.includes(id));
      expect(created).toHaveLength(1);
      expect([...issuerUnderTest.passwordAuthSessions]).toEqual(created);
    });

    it("keeps this browser signed in and ends the person's other browsers", async () => {
      const issuerUnderTest = await issuer(STAFF_REQUIRED);
      await issuerUnderTest.signIn();
      const otherBrowser = String(issuerUnderTest.rows.session?.[0]?.id);
      issuerUnderTest.jar.clear();

      await enrol(issuerUnderTest);

      const remaining = (issuerUnderTest.rows.session ?? []).map((row) => String(row.id));
      expect(remaining).toHaveLength(1);
      expect(remaining).not.toContain(otherBrowser);
      expect(issuerUnderTest.effectFailures).toEqual([]);
    });
  });
});
