import { type AuthDatabase, createAuth } from "@auction/auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { describe, expect, it, vi } from "vitest";

/**
 * OAuth 2.0 requires the authorize request's `state` on every error response sent back to the
 * client, so the client can tell the response belongs to the sign-in it started. These tests run
 * the real Better Auth issuer (`createAuth`, with the patched OIDC provider) and check each error
 * it redirects to a client with.
 */
const BASE = "https://auth.test";
const FIRST_PARTY_CLIENT_ID = "lax-bid-web";
const THIRD_PARTY_CLIENT_ID = "partner-app";
const DISABLED_CLIENT_ID = "retired-app";
const REDIRECT_URI = "https://lax.test/api/auth/callback/lax-bid-web";
const PASSWORD = "a-password-123";
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const STATE = "state/with+chars=";

type Rows = Record<string, Record<string, unknown>[]>;

async function issuer() {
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
      stampPasswordAuth: vi.fn(async () => undefined),
      stampMfaCompleted: vi.fn(async () => undefined),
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
      readSubjectPolicyInputs: async () => ({ markers: [], policies: [] }),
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
  for (const [clientId, disabled] of [
    [FIRST_PARTY_CLIENT_ID, false],
    [THIRD_PARTY_CLIENT_ID, false],
    [DISABLED_CLIENT_ID, true],
  ] as const) {
    await context.adapter.create({
      model: "oauthApplication",
      data: {
        clientId,
        name: clientId,
        clientSecret: "hashed-secret",
        redirectUrls: REDIRECT_URI,
        type: "web",
        disabled,
        createdAt: now,
        updatedAt: now,
      },
    });
  }
  const person = await context.internalAdapter.createUser({
    id: "client-1",
    email: "client@example.com",
    name: "Client",
    emailVerified: true,
  } as never);
  await context.internalAdapter.createAccount({
    userId: person.id,
    providerId: "credential",
    accountId: person.id,
    password: await context.password.hash(PASSWORD),
  } as never);

  const jar = new Map<string, string>();
  const send = async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("origin", BASE);
    if (jar.size > 0) {
      headers.set("cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
    }
    const response = await auth.handler(new Request(url, { ...init, headers }));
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
  const signIn = async () => {
    const response = await send(`${BASE}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "client@example.com", password: PASSWORD }),
    });
    expect(response.status).toBe(200);
  };
  return { send, signIn };
}

function authorizeUrl(extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    client_id: FIRST_PARTY_CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: "openid profile email",
    state: STATE,
    nonce: "n-1",
    code_challenge: CODE_CHALLENGE,
    code_challenge_method: "S256",
    ...extra,
  });
  return `${BASE}/api/auth/oauth2/authorize?${params}`;
}

/** Where the issuer sends the browser back to the client. */
function clientRedirect(response: Response): URL {
  expect(response.status).toBe(302);
  const location = response.headers.get("location");
  if (!location) throw new Error("no redirect");
  const url = new URL(location, BASE);
  expect(`${url.origin}${url.pathname}`).toBe(REDIRECT_URI);
  return url;
}

describe("OIDC authorize error redirects carry the request state", () => {
  it("returns login_required with the state to a silent check with no session", async () => {
    const { send } = await issuer();

    const url = clientRedirect(await send(authorizeUrl({ prompt: "none" })));

    expect(url.searchParams.get("error")).toBe("login_required");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("returns client_disabled with the state for a disabled client", async () => {
    const { send } = await issuer();

    const url = clientRedirect(
      await send(authorizeUrl({ prompt: "none", client_id: DISABLED_CLIENT_ID })),
    );

    expect(url.searchParams.get("error")).toBe("client_disabled");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("returns login_required with the state when max_age needs a new sign-in", async () => {
    const { send, signIn } = await issuer();
    await signIn();
    await new Promise((resolve) => setTimeout(resolve, 1100));

    const url = clientRedirect(await send(authorizeUrl({ prompt: "none", max_age: "0" })));

    expect(url.searchParams.get("error")).toBe("login_required");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("returns consent_required with the state when a client still needs consent", async () => {
    const { send, signIn } = await issuer();
    await signIn();

    const url = clientRedirect(
      await send(authorizeUrl({ prompt: "none", client_id: THIRD_PARTY_CLIENT_ID })),
    );

    expect(url.searchParams.get("error")).toBe("consent_required");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("returns account_selection_required with the state", async () => {
    const { send, signIn } = await issuer();
    await signIn();

    const url = clientRedirect(await send(authorizeUrl({ prompt: "select_account" })));

    expect(url.searchParams.get("error")).toBe("account_selection_required");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("returns invalid_scope with the state", async () => {
    const { send, signIn } = await issuer();
    await signIn();

    const url = clientRedirect(await send(authorizeUrl({ scope: "openid not-a-scope" })));

    expect(url.searchParams.get("error")).toBe("invalid_scope");
    expect(url.searchParams.get("state")).toBe(STATE);
  });

  it("adds no state parameter when the request sent none", async () => {
    const { send } = await issuer();
    const withoutState = new URL(authorizeUrl({ prompt: "none" }));
    withoutState.searchParams.delete("state");

    const url = clientRedirect(await send(withoutState.toString()));

    expect(url.searchParams.get("error")).toBe("login_required");
    expect(url.searchParams.has("state")).toBe(false);
  });
});
