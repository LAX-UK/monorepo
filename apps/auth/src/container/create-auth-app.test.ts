import { createHmac } from "node:crypto";
import { AUTH_IP_ADDRESS_HEADERS } from "@auction/auth";
import { getIp } from "better-auth/api";
import { Hono } from "hono";
import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import { parseAuthEnv } from "../env.js";
import { type CreateAuthAppOptions, createAuthApp } from "./create-auth-app.js";

type BuildAppOptions = {
  fedcmEnabled?: boolean;
  passkeysEnabled?: boolean;
  authHandler?: (request: Request) => Promise<Response>;
  trustedProxyCidrs?: string;
};

function buildApp(
  session: unknown = null,
  getSessionImpl?: () => Promise<unknown>,
  options: BuildAppOptions = {},
) {
  const internal = new Hono().post("/oauth/token", (c) => c.json({ internal: true }));
  const counter = { inc: vi.fn() };
  const auth = {
    handler: vi.fn(async () => Response.json({ handledBy: "issuer" })),
    $context: Promise.resolve({ secret: "development-secret" }),
    api: {
      getJwks: vi.fn(async () => ({ keys: [{ kid: "kid-1" }] })),
      getSession: vi.fn(getSessionImpl ?? (async () => session)),
    },
  };
  const env = parseAuthEnv({
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://localhost/auction",
    BETTER_AUTH_SECRET: "development-secret",
    OIDC_ISSUER_URL: "https://auth.test",
    WEB_ORIGIN: "https://web.test",
    ...(options.fedcmEnabled ? { FEDCM_ENABLED: "true" } : {}),
    ...(options.passkeysEnabled ? { PASSKEYS_ENABLED: "true" } : {}),
    ...(options.trustedProxyCidrs ? { AUTH_TRUSTED_PROXY_CIDRS: options.trustedProxyCidrs } : {}),
  });
  const app = createAuthApp({
    log: pino({ enabled: false }),
    issuerHttpOutcomes: counter,
    operational: {
      db: { execute: vi.fn(async () => ({ rows: [] })) },
      auth,
      nodeEnv: "test",
      metrics: { metrics: vi.fn(async () => "# metrics") },
      internal: {
        redis: {} as CreateAuthAppOptions["oidc"]["redis"],
        routes: internal,
      },
    },
    oidc: {
      env,
      db: {} as CreateAuthAppOptions["oidc"]["db"],
      sessionStampStore: {} as CreateAuthAppOptions["oidc"]["sessionStampStore"],
      readTwoFactorRequirement: vi.fn(async () => ({ required: false, sources: [] })),
      twoFactorAuthorizeGate: vi.fn(async () => ({ kind: "pass" as const })),
      redis: {} as CreateAuthAppOptions["oidc"]["redis"],
      auth,
      webOrigins: ["https://web.test"],
      refreshFamilies: {
        findAndPrepare: vi.fn(async () => null),
        completeRotation: vi.fn(async () => undefined),
        revokeFamily: vi.fn(async () => undefined),
        deleteFamilyTokens: vi.fn(async () => undefined),
      },
      browserSignIns: {
        signOut: { isSignInOf: vi.fn(async () => false), end: vi.fn() },
        refreshGuard: { isLive: vi.fn(async () => true) },
        tokenBinding: { bindIssued: vi.fn(async () => undefined) },
      },
      idTokenRenewal: {
        rememberIssued: vi.fn(async () => undefined),
        renew: vi.fn(async () => null),
      },
      replay: {
        reserve: vi.fn(async () => true),
        get: vi.fn(async () => null),
        put: vi.fn(async () => undefined),
        delete: vi.fn(async () => undefined),
      },
      services: {
        oidc: {
          sessions: {},
          logout: {
            revokeIdentitySessions: vi.fn(),
            revokeSubject: vi.fn(),
            revokeClientSubject: vi.fn(),
          },
          logoutDelivery: {},
          confidentialClients: { authenticate: vi.fn(async () => null) },
          tokenManagement: {},
          tokenExchange: {},
        },
        ssf: { streams: {}, delivery: {} },
      } as unknown as CreateAuthAppOptions["oidc"]["services"],
      passkeyGrants: { grant: vi.fn(async () => undefined), holds: vi.fn(async () => false) },
      authHandler: options.authHandler ?? vi.fn(async () => Response.json({ handledBy: "issuer" })),
      metrics: { refreshRotationOutcomes: counter, tokenExchangeOutcomes: counter },
    },
  } as unknown as CreateAuthAppOptions);
  return app;
}

describe("auth HTTP app composition", () => {
  it("mounts operational, discovery, protocol, and internal routes", async () => {
    const app = buildApp();
    await expect((await app.request("/health/live")).json()).resolves.toMatchObject({
      service: "auction-auth",
      status: "ok",
    });
    const paths = app.routes.map((route) => route.path);
    expect(paths).toContain("/.well-known/openid-configuration");
    expect(paths).toContain("/.well-known/ssf-configuration");
    expect(paths).toContain("/ssf/stream");
    expect(paths).toContain("/internal/oauth/token");
    expect(paths).toContain("/api/auth/oauth2/endsession");
    expect(paths).toContain("/login");
    expect(paths).toContain("/magic-link");
    expect(paths).toContain("/hosted-auth.css");
    expect(paths).toContain("/hosted-auth-runtime.js");
    expect(paths).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(paths).toContain("/hosted-auth/lockups/lax-account-dark.svg");
    expect(paths).toContain("/hosted-auth/lockups/lax-bid-compact.svg");
    expect(paths).toContain("/hosted-auth/lockups/lax-art-dark.svg");
    expect(paths).toContain("/hosted-auth/images/signin-gallery.webp");
    expect(paths).toContain("/hosted-theme.js");
    expect(paths).toContain("/hosted-auth/fonts/montserrat-latin-wght-normal.woff2");
    expect(paths).toContain("/hosted-auth/favicons/favicon-32x32.png");
  });

  it("renders the LAX Account frame and Shop chip for a validated Shop authorization query", async () => {
    const app = buildApp();
    const query =
      "response_type=code&client_id=lax-shop-web&redirect_uri=http://localhost:3010/auth/callback&scope=openid&state=abc&nonce=def&code_challenge=challenge&code_challenge_method=S256";
    const response = await app.request(`https://auth.test/login?${query}`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(html).toContain(
      'to buy at <span class="product-name product-name--shop">LAX Shop</span>',
    );
    expect(html).toContain("/hosted-auth/favicons/favicon.ico");
    expect(html).toContain("Sign in");
    expect(html).toContain("field-control");
    expect(html).toContain("btn btn-primary");
    expect(html).toContain('data-email-first="true"');
    expect(html).toContain("client_id=lax-shop-web");
    expect(html).not.toMatch(/href="\/[^"]*code_challenge/);
    expect(html).not.toContain("challenges.cloudflare.com");
    expect(html).not.toContain('params.get("callbackURL")');
  });

  it("renders the same LAX Account frame for Bid, naming Bid as the destination", async () => {
    const app = buildApp();
    const response = await app.request("https://auth.test/login?client_id=lax-bid-web");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("/hosted-auth/lockups/lax-account.svg");
    expect(html).toContain('to bid at <span class="product-name product-name--bid">LAX Bid</span>');
    expect(html).toContain('class="brand-logo only-dark"');
    expect(html).toContain("/hosted-auth/lockups/lax-account-dark.svg");
    expect(html).toContain("product-back-link");
    expect(html).toContain("Back to LAX Bid");
  });

  it("serves lockups and self-hosted fonts from the issuer", async () => {
    const app = buildApp();
    const lockup = await app.request("https://auth.test/hosted-auth/lockups/lax-account-dark.svg");
    expect(lockup.status).toBe(200);
    expect(lockup.headers.get("content-type")).toContain("image/svg+xml");
    const painting = await app.request("https://auth.test/hosted-auth/images/signin-gallery.webp");
    expect(painting.status).toBe(200);
    expect(painting.headers.get("content-type")).toBe("image/webp");
    const theme = await app.request("https://auth.test/hosted-theme.js");
    expect(theme.status).toBe(200);
    expect(theme.headers.get("content-type")).toContain("text/javascript");
    const font = await app.request(
      "https://auth.test/hosted-auth/fonts/outfit-latin-wght-normal.woff2",
    );
    expect(font.status).toBe(200);
    expect(font.headers.get("content-type")).toBe("font/woff2");
  });

  it("answers a browser navigation to a failing API route with a branded page, XHR with JSON", async () => {
    const app = buildApp(null, undefined, {
      authHandler: async () => Response.json({ error: "invalid_request" }, { status: 400 }),
    });
    const url = "https://auth.test/api/auth/oauth2/authorize?client_id=lax-bid-web";
    const nav = await app.request(url, {
      headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-mode": "navigate" },
    });
    expect(nav.status).toBeGreaterThanOrEqual(400);
    expect(nav.headers.get("content-type")).toContain("text/html");
    expect(await nav.text()).toContain("Start again");
    const xhr = await app.request(url, {
      headers: { accept: "application/json", "sec-fetch-mode": "cors" },
    });
    expect(xhr.headers.get("content-type")).toContain("application/json");
    expect(await xhr.json()).toHaveProperty("error");
  });

  it("answers a browser navigation to an unknown path with the hosted 404 page, others with JSON", async () => {
    const app = buildApp(null);
    const url = "https://auth.test/no-such-page";
    const nav = await app.request(url, {
      headers: { accept: "text/html,application/xhtml+xml", "sec-fetch-mode": "navigate" },
    });
    expect(nav.status).toBe(404);
    expect(nav.headers.get("content-type")).toContain("text/html");
    expect(await nav.text()).toContain("We can’t find that page");
    const api = await app.request(url, { headers: { accept: "application/json" } });
    expect(api.status).toBe(404);
    expect(await api.json()).toEqual({ error: "not_found" });
  });

  it("serves vendored LAX favicons for hosted auth HTML", async () => {
    const app = buildApp();
    const response = await app.request("https://auth.test/hosted-auth/favicons/favicon-32x32.png");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(100);
  });

  it("serves the branding favicon.ico at the root /favicon.ico", async () => {
    const app = buildApp();
    const root = await app.request("https://auth.test/favicon.ico");
    expect(root.status).toBe(200);
    expect(root.headers.get("content-type")).toBe("image/x-icon");
    const vendored = await app.request("https://auth.test/hosted-auth/favicons/favicon.ico");
    expect(Buffer.from(await root.arrayBuffer())).toEqual(
      Buffer.from(await vendored.arrayBuffer()),
    );
  });

  it("redirects bare root to hosted login preserving query", async () => {
    const app = buildApp();
    const response = await app.request("https://auth.test/?client_id=lax-shop-admin");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-shop-admin");
  });

  it("redirects staff sign-up to staff login", async () => {
    const app = buildApp();
    const response = await app.request("https://auth.test/sign-up?client_id=lax-shop-admin");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login?client_id=lax-shop-admin");
  });

  it("redirects prompt=create login requests to hosted sign-up", async () => {
    const app = buildApp();
    const response = await app.request(
      "https://auth.test/login?client_id=lax-bid-web&prompt=create",
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/sign-up?client_id=lax-bid-web&prompt=create");
  });

  it("skips signed-in restart redirect when oidc_login_prompt cookie is present", async () => {
    const app = buildApp({ session: { id: "s1" }, user: { id: "u1" } });
    const response = await app.request("https://auth.test/login?client_id=lax-shop-web", {
      headers: { cookie: "oidc_login_prompt=signed-value" },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Sign in");
  });

  it("reads Account's re-check from the provider's signed prompt cookie after its redirect", async () => {
    const app = buildApp(null);
    const kept = JSON.stringify({
      response_type: "code",
      client_id: "lax-account-web",
      redirect_uri: "http://localhost:3040/api/auth/callback",
      scope: "openid",
      state: "account-state",
      nonce: "n",
      code_challenge: "c",
      code_challenge_method: "S256",
      prompt: "login",
      reauth_reason: "sign_out_devices",
    });
    const signature = createHmac("sha256", "development-secret").update(kept).digest("base64");
    const response = await app.request(
      "https://auth.test/login?client_id=lax-account-web&code=provider-code&state=account-state",
      { headers: { cookie: `oidc_login_prompt=${encodeURIComponent(`${kept}.${signature}`)}` } },
    );
    const html = await response.text();
    expect(html).toContain("<h1>Confirm it&#39;s you</h1>");
    expect(html).toContain("Before you sign out another device, we need you to sign in again.");
    expect(html).not.toContain("Create account");
  });

  it("asks which account to use when a live session meets a bare sign-in or sign-up visit", async () => {
    const app = buildApp({
      session: { id: "s1" },
      user: { id: "u1", name: "Jane Doe", email: "jane.doe@example.test" },
    });
    for (const path of ["login", "sign-up"]) {
      const response = await app.request(`https://auth.test/${path}?client_id=lax-shop-web`);
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain("Use a different account");
      expect(html).toContain('href="http://localhost:3020/login"');
      expect(html).not.toContain("jane.doe@example.test");
    }
  });

  it("still renders the login form when a session accompanies a resumable authorize query", async () => {
    const app = buildApp({ session: { id: "s1" }, user: { id: "u1" } });
    const query =
      "response_type=code&client_id=lax-shop-web&redirect_uri=http://localhost:3010/auth/callback&scope=openid&state=abc&nonce=def&code_challenge=challenge&code_challenge_method=S256";
    const response = await app.request(`https://auth.test/login?${query}`);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Sign in");
  });

  it("fails open and renders login when session lookup throws", async () => {
    const app = buildApp(null, async () => {
      throw new Error("session store down");
    });
    const response = await app.request("https://auth.test/login?client_id=lax-shop-web");
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("Sign in");
  });

  it("serves scoped hosted CSS without global button or input rules", async () => {
    const app = buildApp();
    const response = await app.request("https://auth.test/hosted-auth.css");
    expect(response.status).toBe(200);
    const css = await response.text();
    expect(css).toContain("--auth-column: 28rem");
    expect(css).toContain(".field-control");
    expect(css).toContain(".btn-reveal");
    expect(css).toContain("border: 1px solid var(--color-input-border)");
    expect(css).toContain(".field-input:focus-visible");
    expect(css).toContain(".field-input:-webkit-autofill");
    expect(css).not.toContain("input:not([type=");
    expect(css).not.toContain("button {");
  });

  it("registers FedCM config when FEDCM_ENABLED", async () => {
    const app = buildApp(null, undefined, { fedcmEnabled: true });
    const response = await app.request("https://auth.test/fedcm/config.json");
    expect(response.status).toBe(200);
  });

  it("emits Set-Login for auth API Response set-cookie (login-status middleware contract)", async () => {
    const { createLoginStatusMiddleware } = await import("../http/login-status.middleware.js");
    const authApi = new Hono();
    authApi.all(
      "/api/auth/*",
      () =>
        new Response(JSON.stringify({ session: null }), {
          headers: {
            "content-type": "application/json",
            "set-cookie": "better-auth.session_token=tok; Path=/; HttpOnly",
          },
        }),
    );
    const app = new Hono();
    app.use("*", createLoginStatusMiddleware());
    app.route("/", authApi);
    const response = await app.request("https://auth.test/api/auth/get-session");
    expect(await response.json()).toEqual({ session: null });
    expect(response.headers.get("Set-Login")).toBe("logged-in");
  });

  it("registers token parsing before refresh and exchange, and internal routes before catch-all", () => {
    const routes = buildApp().routes;
    const parser = routes.findIndex(
      (route) => route.method === "ALL" && route.path === "/api/auth/oauth2/token",
    );
    const refresh = routes.findIndex(
      (route, index) => index > parser && route.method === "ALL" && route.path === "/api/auth/*",
    );
    const exchange = routes.findIndex(
      (route) => route.method === "POST" && route.path === "/api/auth/oauth2/token",
    );
    const internal = routes.findIndex((route) => route.path === "/internal/oauth/token");
    const reverseCatchAll = [...routes]
      .reverse()
      .findIndex((route) => route.method === "ALL" && route.path === "/api/auth/*");
    const catchAll = routes.length - reverseCatchAll - 1;
    expect(parser).toBeGreaterThan(-1);
    expect(refresh).toBeGreaterThan(parser);
    expect(exchange).toBeGreaterThan(refresh);
    expect(internal).toBeLessThan(catchAll);
  });
});

describe("passkey pages", () => {
  const signInQuery =
    "client_id=lax-shop-web&response_type=code&redirect_uri=https://test-shop.lax.bid/auth/callback&scope=openid&state=s&nonce=n&code_challenge=c&code_challenge_method=S256";

  it("are not served while passkeys are off: no add page, no passkey button, no passkey script entry points", async () => {
    const app = buildApp();
    expect((await app.request("/account-action/passkey")).status).toBe(404);
    expect(await (await app.request(`/login?${signInQuery}`)).text()).not.toContain("passkey");
  });

  it("are served once the environment turns passkeys on", async () => {
    const app = buildApp(null, undefined, { passkeysEnabled: true });
    const add = await app.request("/account-action/passkey");
    // No sign-in and no permission: the expired page, which says nothing about the account.
    expect(add.status).toBe(403);
    expect(await add.text()).toContain("This link has expired");
    const login = await (await app.request(`/login?${signInQuery}`)).text();
    expect(login).toContain("data-passkey-button");
    expect(login).toContain('autocomplete="username webauthn"');
    for (const script of ["/hosted-passkey-add.js", "/hosted-confirm.js"]) {
      expect((await app.request(script)).status).toBe(200);
    }
  });
});

describe("trusted client address for Better Auth hooks", () => {
  const TRUSTED = "x-lax-trusted-client-ip";

  async function seenAddress(
    peer: string,
    headers: Record<string, string>,
    trustedProxyCidrs?: string,
  ): Promise<string | null> {
    let seen: string | null = null;
    const app = buildApp(null, undefined, {
      ...(trustedProxyCidrs ? { trustedProxyCidrs } : {}),
      authHandler: async (request) => {
        seen = request.headers.get(TRUSTED);
        return Response.json({});
      },
    });
    await app.request(
      "/api/auth/sign-in/email",
      { method: "POST", headers, body: "{}" },
      { incoming: { socket: { remoteAddress: peer } } },
    );
    return seen;
  }

  it("ignores a spoofed X-Forwarded-For from an untrusted peer", async () => {
    await expect(
      seenAddress("198.51.100.20", { "x-forwarded-for": "1.2.3.4" }, "10.0.0.0/8"),
    ).resolves.toBe("198.51.100.20");
  });

  it("does not store a forged X-Forwarded-For as the session address", async () => {
    let recorded: string | null = null;
    const app = buildApp(null, undefined, {
      trustedProxyCidrs: "10.0.0.0/8",
      authHandler: async (request) => {
        // The address Better Auth writes on the session row, read with the issuer's settings.
        recorded = getIp(request.headers, {
          advanced: { ipAddress: { ipAddressHeaders: [...AUTH_IP_ADDRESS_HEADERS] } },
        });
        return Response.json({});
      },
    });
    await app.request(
      "/api/auth/sign-in/email",
      { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: "{}" },
      { incoming: { socket: { remoteAddress: "198.51.100.20" } } },
    );
    expect(recorded).toBe("198.51.100.20");
  });

  it("uses the forwarded client behind a trusted proxy", async () => {
    await expect(
      seenAddress("10.0.0.5", { "x-forwarded-for": "203.0.113.7" }, "10.0.0.0/8"),
    ).resolves.toBe("203.0.113.7");
  });

  it("replaces a client-sent trusted header with the resolved address", async () => {
    await expect(
      seenAddress("198.51.100.20", { [TRUSTED]: "1.2.3.4" }, "10.0.0.0/8"),
    ).resolves.toBe("198.51.100.20");
  });

  it("drops a client-sent trusted header when the peer is unknown", async () => {
    const app = buildApp(null, undefined, {
      authHandler: async (request) => Response.json({ seen: request.headers.get(TRUSTED) }),
    });
    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { [TRUSTED]: "1.2.3.4" },
      body: "{}",
    });
    await expect(res.json()).resolves.toEqual({ seen: null });
  });
});
