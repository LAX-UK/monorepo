import { createHash, generateKeyPairSync, randomBytes, sign as signData } from "node:crypto";
import { type Server, createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Reviewer test for PR #1620 (final recheck). Not part of the PR.
 *
 * Full browser round trip for the step-up "Sign in again" against a FAKE OIDC ISSUER running on a
 * real local HTTP server: real authorize redirect, real PKCE check, real RS256-signed ID token, real
 * JWKS fetch and verification (verifyIdentityToken), real token endpoint client, real LAX Admin
 * login + callback route handlers, real completeStaffLogin, memory session store, and the real BFF
 * step-up check (forwardAdminRequest). Only next/headers cookies and the DI container are stubbed.
 *
 * The fake issuer keeps one Identity session for the browser. It mints a NEW session (fresh
 * auth_time) only when the authorize request carries prompt=login or max_age=0 — like Better Auth
 * — unless `issuer.ignorePrompt` is set, which models an issuer answering silently.
 */

const ADMIN = "https://admin.example.com";
const CLIENT_ID = "lax-shop-admin";
const CLIENT_SECRET = "secret-minimum-length-for-tests";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");
function signJwt(payload: Record<string, unknown>): string {
  const head = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" }));
  const body = b64u(JSON.stringify(payload));
  const sig = signData("RSA-SHA256", Buffer.from(`${head}.${body}`), privateKey);
  return `${head}.${body}.${b64u(sig)}`;
}

const issuer = {
  origin: "",
  /** The browser's Identity session: when it was created (auth_time), in epoch seconds. */
  sessionCreatedAt: 0,
  ignorePrompt: false,
  authorizeRequests: [] as URLSearchParams[],
  codes: new Map<
    string,
    { nonce: string; authTime: number; challenge: string; redirectUri: string; used: boolean }
  >(),
};

let server: Server;

function startIssuer(): Promise<void> {
  server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", issuer.origin);
    if (url.pathname === "/.well-known/jwks.json") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (url.pathname === "/api/auth/oauth2/authorize") {
      const p = url.searchParams;
      issuer.authorizeRequests.push(p);
      const redirectUri = p.get("redirect_uri") ?? "";
      if (
        p.get("client_id") !== CLIENT_ID ||
        redirectUri !== `${ADMIN}/api/auth/callback` ||
        p.get("response_type") !== "code" ||
        p.get("code_challenge_method") !== "S256"
      ) {
        res.writeHead(400).end("bad authorize request");
        return;
      }
      const now = Math.floor(Date.now() / 1000);
      const forceLogin = p.get("prompt") === "login" || p.get("max_age") === "0";
      if (forceLogin && !issuer.ignorePrompt) {
        // The person types password + code; a new Identity session is created now.
        issuer.sessionCreatedAt = now;
      }
      const code = randomBytes(16).toString("base64url");
      issuer.codes.set(code, {
        nonce: p.get("nonce") ?? "",
        authTime: issuer.sessionCreatedAt,
        challenge: p.get("code_challenge") ?? "",
        redirectUri,
        used: false,
      });
      const back = new URL(redirectUri);
      back.searchParams.set("code", code);
      back.searchParams.set("state", p.get("state") ?? "");
      res.writeHead(302, { location: back.toString() }).end();
      return;
    }
    if (url.pathname === "/api/auth/oauth2/token" && req.method === "POST") {
      let raw = "";
      req.on("data", (c) => {
        raw += c;
      });
      req.on("end", () => {
        const body = new URLSearchParams(raw);
        const basic = Buffer.from(
          (req.headers.authorization ?? "").replace(/^Basic /, ""),
          "base64",
        ).toString();
        if (basic !== `${CLIENT_ID}:${CLIENT_SECRET}`) {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "invalid_client" }));
          return;
        }
        const now = Math.floor(Date.now() / 1000);
        if (body.get("grant_type") === "authorization_code") {
          const entry = issuer.codes.get(body.get("code") ?? "");
          const verifier = body.get("code_verifier") ?? "";
          const challenge = createHash("sha256").update(verifier).digest("base64url");
          if (
            !entry ||
            entry.used ||
            entry.challenge !== challenge ||
            entry.redirectUri !== body.get("redirect_uri")
          ) {
            res.writeHead(400, { "content-type": "application/json" });
            res.end(JSON.stringify({ error: "invalid_grant" }));
            return;
          }
          entry.used = true;
          const idToken = signJwt({
            iss: issuer.origin,
            aud: CLIENT_ID,
            sub: "staff-1",
            iat: now,
            exp: now + 600,
            nonce: entry.nonce,
            ...(entry.authTime ? { auth_time: entry.authTime } : {}),
            sid: `sid-${entry.authTime}`,
            acr: "silver",
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              id_token: idToken,
              refresh_token: "rt",
              access_token: "opaque",
              token_type: "Bearer",
              expires_in: 600,
            }),
          );
          return;
        }
        // RFC 8693 exchange to the shop-api token.
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({ access_token: "shop-api-at", token_type: "Bearer", expires_in: 600 }),
        );
      });
      return;
    }
    res.writeHead(404).end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      issuer.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve();
    });
  });
}

const cookieStore = new Map<string, { value: string }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => cookieStore.get(name),
    set: (name: string, value: string) => {
      cookieStore.set(name, { value });
    },
    delete: (name: string) => {
      cookieStore.delete(name);
    },
  }),
}));

const { createMemorySessionStore } = await import(
  "../../../server/infrastructure/memory-session-store.js"
);
const sessions = createMemorySessionStore();
const configHolder: { config: Record<string, unknown> } = { config: {} };

vi.mock("../../../server/container", async () => {
  const { startStaffLogin } = await import("../../../server/application/start-staff-login.js");
  const { completeStaffLogin } = await import(
    "../../../server/application/complete-staff-login.js"
  );
  return {
    getShopAdminContainer: () => ({
      config: configHolder.config,
      sessions,
      startStaffLogin,
      completeStaffLogin,
    }),
  };
});

const { SHOP_ADMIN_LOGIN_COOKIE, shopAdminSessionCookie } = await import(
  "../../../lib/session-cookie.js"
);
const { forwardAdminRequest } = await import(
  "../../../server/application/forward-admin-request.js"
);
const { recentStepUpReauth, startStepUpReauth } = await import(
  "../../../components/step-up-reauth.client.js"
);
const { shopAdminLoginErrorView } = await import("../../../server/domain/login-error.vm.js");
const login = await import("./login/route.js");
const callback = await import("./callback/route.js");

type Hop = { url: string; status: number; location: string | null };

/** A browser following redirects between LAX Admin route handlers and the fake issuer. */
async function browse(start: string): Promise<{ hops: Hop[]; final: URL }> {
  const hops: Hop[] = [];
  let current = new URL(start, ADMIN);
  for (let i = 0; i < 12; i += 1) {
    let response: Response;
    if (current.origin === issuer.origin) {
      response = await fetch(current, { redirect: "manual" });
    } else if (current.origin === ADMIN && current.pathname === "/api/auth/login") {
      response = await login.GET(new Request(current));
    } else if (current.origin === ADMIN && current.pathname === "/api/auth/callback") {
      response = await callback.GET(new Request(current));
    } else {
      // An app page (or any other origin): the browser stops here.
      return { hops, final: current };
    }
    const location = response.headers.get("location");
    hops.push({ url: current.toString(), status: response.status, location });
    if (!location || response.status < 300 || response.status >= 400) {
      return { hops, final: current };
    }
    current = new URL(location, current);
  }
  throw new Error(`redirect loop: ${hops.map((h) => h.url).join(" -> ")}`);
}

const SESSION_COOKIE = () => shopAdminSessionCookie(configHolder.config as never);

function refundThroughBff() {
  const forward = vi.fn(async () => ({ status: 201, headers: {}, body: new ArrayBuffer(0) }));
  const result = forwardAdminRequest({
    config: configHolder.config as never,
    sessions,
    renewal: { refresh: vi.fn(), verifyIdToken: vi.fn(), exchangeForShopApi: vi.fn() } as never,
    adminApi: { forward },
    clock: { nowMs: () => Date.now() },
    sessionId: cookieStore.get(SESSION_COOKIE())?.value ?? null,
    bffPath: "/api/admin/refunds",
    method: "POST",
    origin: ADMIN,
    csrfHeader: null,
    csrfCookie: null,
    fromServerAction: true,
    body: undefined,
    forwardHeaders: {},
  });
  return { result, forward };
}

function stubBrowser(search: string) {
  const store = new Map<string, string>();
  const assign = vi.fn();
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.stubGlobal("window", { location: { assign, search } });
  return assign;
}

beforeAll(async () => {
  await startIssuer();
  configHolder.config = {
    NODE_ENV: "test",
    publicOrigin: ADMIN,
    bffInternalOrigin: ADMIN,
    oidcIssuer: issuer.origin,
    oidcInternalIssuer: issuer.origin,
    oidcClientId: CLIENT_ID,
    oidcClientSecret: CLIENT_SECRET,
    shopApiBaseUrl: "http://shop-api.internal",
    redisUrl: "redis://127.0.0.1:6379",
    sessionEncryptionKey: "01234567890123456789012345678901",
    sessionTtlSeconds: 3600,
  };
});

afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});

beforeEach(async () => {
  cookieStore.clear();
  issuer.ignorePrompt = false;
  issuer.authorizeRequests = [];
  const now = Math.floor(Date.now() / 1000);
  // Identity session and LAX Admin session both an hour old: a refund needs a step-up.
  issuer.sessionCreatedAt = now - 3600;
  await sessions.save(
    "old-session",
    {
      subject: "staff-1",
      sid: "sid-old",
      idToken: "id",
      accessToken: "access",
      refreshToken: "refresh",
      accessTokenExpiresAtMs: Date.now() + 3_600_000,
      authTime: now - 3600,
      acr: "silver",
    },
    3600,
  );
  cookieStore.set(SESSION_COOKIE(), { value: "old-session" });
});

describe("PR #1620 final recheck: step-up Sign in again against a fake issuer", () => {
  it("before: the refund is refused by the BFF step-up check (fail-closed)", async () => {
    const { result, forward } = refundThroughBff();
    await expect(result).rejects.toThrow();
    expect(forward).not.toHaveBeenCalled();
  });

  it("fresh sign-in: prompt=login + max_age=0 reach the issuer, new auth_time saved, back to the page in 4 hops, no loop, refund passes", async () => {
    const assign = stubBrowser("?tab=refunds");
    startStepUpReauth("/orders/o-1042");
    const href = assign.mock.calls[0]?.[0] as string;
    expect(href).toBe(
      `/api/auth/login?reauth=1&returnTo=${encodeURIComponent("/orders/o-1042?tab=refunds")}`,
    );

    const { hops, final } = await browse(href);
    expect(hops.map((h) => new URL(h.url).pathname)).toEqual([
      "/api/auth/login",
      "/api/auth/oauth2/authorize",
      "/api/auth/callback",
    ]);
    expect(final.toString()).toBe(`${ADMIN}/orders/o-1042?tab=refunds`);

    const authorize = issuer.authorizeRequests[0];
    expect(issuer.authorizeRequests).toHaveLength(1);
    expect(authorize?.get("prompt")).toBe("login");
    expect(authorize?.get("max_age")).toBe("0");

    const newId = cookieStore.get(SESSION_COOKIE())?.value ?? "";
    expect(newId).not.toBe("old-session");
    const saved = await sessions.get(newId);
    expect(saved?.authTime).toBe(issuer.sessionCreatedAt);
    expect(Math.floor(Date.now() / 1000) - (saved?.authTime ?? 0)).toBeLessThan(5);
    expect(await sessions.get("old-session")).toBeNull();
    expect(cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)).toBeUndefined();

    const { result, forward } = refundThroughBff();
    await expect(result).resolves.toMatchObject({ status: 201 });
    expect(forward).toHaveBeenCalledOnce();
  });

  it("issuer answers silently (ignores prompt): refused at callback, old session kept, lands on /login error with no plain 'Sign in again', browser guard set", async () => {
    issuer.ignorePrompt = true;
    const assign = stubBrowser("");
    startStepUpReauth("/orders/o-1042");
    const { hops, final } = await browse(assign.mock.calls[0]?.[0] as string);
    expect(hops).toHaveLength(3);
    expect(final.pathname).toBe("/login");
    expect(final.searchParams.get("error")).toBe("reauth_not_fresh");
    expect(final.searchParams.get("returnTo")).toBe("/orders/o-1042");
    expect(cookieStore.get(SESSION_COOKIE())?.value).toBe("old-session");

    const view = shopAdminLoginErrorView("reauth_not_fresh");
    expect(view.showRetrySignIn).toBe(false); // no link back into the same silent loop
    expect(view.showUseDifferentAccount).toBe(true); // switch-account: sign out + prompt=login
    expect(view.switchAccountLabel).toBe("Sign out and sign in again");

    const { result, forward } = refundThroughBff();
    await expect(result).rejects.toThrow();
    expect(forward).not.toHaveBeenCalled();
    expect(recentStepUpReauth()).toBe(true); // kit shows STAFF_STEP_UP_FAILED, not the prompt again
  });

  it("an ordinary /api/auth/login (no reauth=1) sends neither prompt nor max_age and is not checked for freshness", async () => {
    for (const flag of ["", "&reauth=0", "&reauth=true", "&reauth=yes"]) {
      issuer.authorizeRequests = [];
      const { final } = await browse(`/api/auth/login?returnTo=%2Foverview${flag}`);
      expect(final.pathname).toBe("/overview");
      expect(issuer.authorizeRequests[0]?.get("prompt")).toBeNull();
      expect(issuer.authorizeRequests[0]?.get("max_age")).toBeNull();
    }
  });

  const hostile = [
    "https://evil.example/steal",
    "//evil.example/steal",
    "/\\evil.example/steal",
    "\\\\evil.example",
    "/%0d%0aLocation:%20https://evil.example",
    "javascript:alert(1)",
    " //evil.example",
    "/\t/evil.example",
    "http:evil.example",
    "",
  ];

  for (const returnTo of hostile) {
    it(`no open redirect for returnTo=${JSON.stringify(returnTo)} (fresh and stale paths)`, async () => {
      const href = `/api/auth/login?reauth=1&returnTo=${encodeURIComponent(returnTo)}`;
      const fresh = await browse(href);
      expect(fresh.final.origin).toBe(ADMIN);
      // A same-origin percent-encoded path is harmless (no header injection: Location is built by URL).
      const expected = returnTo.startsWith("/%0d") ? returnTo : "/overview";
      expect(fresh.final.pathname).toBe(expected);
      for (const h of fresh.hops) expect(h.location ?? "").not.toMatch(/evil\.example\//);

      issuer.ignorePrompt = true;
      issuer.sessionCreatedAt = Math.floor(Date.now() / 1000) - 3600;
      cookieStore.set(SESSION_COOKIE(), { value: "old-session" });
      const stale = await browse(href);
      expect(stale.final.origin).toBe(ADMIN);
      expect(stale.final.pathname).toBe("/login");
      expect(stale.final.searchParams.get("returnTo")).toBe(expected);
    });
  }

  it("a tampered pending cookie (off-site returnTo, reauthRequestedAt removed or garbage) cannot redirect off-site or skip the freshness check", async () => {
    issuer.ignorePrompt = true;
    const toIssuer = await login.GET(
      new Request(`${ADMIN}/api/auth/login?reauth=1&returnTo=%2Forders%2Fo-1`),
    );
    const pending = JSON.parse(cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)?.value ?? "{}");

    // Garbage reauthRequestedAt: freshness check fails closed.
    cookieStore.set(SHOP_ADMIN_LOGIN_COOKIE, {
      value: JSON.stringify({
        ...pending,
        reauthRequestedAt: "abc",
        returnTo: "https://evil.example",
      }),
    });
    const garbage = await browse(toIssuer.headers.get("location") ?? "");
    expect(garbage.final.origin).toBe(ADMIN);
    expect(garbage.final.searchParams.get("error")).toBe("reauth_not_fresh");
    expect(garbage.final.searchParams.get("returnTo")).toBe("/overview");

    // Dropping reauthRequestedAt makes it an ordinary login (the person's own cookie), which
    // saves the OLD auth_time: the BFF step-up still refuses the refund.
    await login.GET(new Request(`${ADMIN}/api/auth/login?reauth=1&returnTo=%2Forders%2Fo-1`));
    const p2 = JSON.parse(cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)?.value ?? "{}");
    const { reauthRequestedAt: _drop, ...rest } = p2;
    cookieStore.set(SHOP_ADMIN_LOGIN_COOKIE, {
      value: JSON.stringify({ ...rest, returnTo: "//evil.example" }),
    });
    const authorizeUrl = new URL(`${issuer.origin}/api/auth/oauth2/authorize`);
    for (const [k, v] of Object.entries({
      client_id: CLIENT_ID,
      redirect_uri: `${ADMIN}/api/auth/callback`,
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(p2.codeVerifier).digest("base64url"),
      state: p2.state,
      nonce: p2.nonce,
    }))
      authorizeUrl.searchParams.set(k, v as string);
    const dropped = await browse(authorizeUrl.toString());
    expect(dropped.final.toString()).toBe(`${ADMIN}/overview`);
    const { result, forward } = refundThroughBff();
    await expect(result).rejects.toThrow();
    expect(forward).not.toHaveBeenCalled();
  });
});
