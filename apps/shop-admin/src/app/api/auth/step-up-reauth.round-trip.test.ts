import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  recentStepUpReauth,
  startStepUpReauth,
} from "../../../components/step-up-reauth.client.js";
import { SHOP_ADMIN_LOGIN_COOKIE, shopAdminSessionCookie } from "../../../lib/session-cookie.js";
import { completeStaffLogin } from "../../../server/application/complete-staff-login.js";
import { forwardAdminRequest } from "../../../server/application/forward-admin-request.js";
import { startStaffLogin } from "../../../server/application/start-staff-login.js";
import { createMemorySessionStore } from "../../../server/infrastructure/memory-session-store.js";

/*
 * The step-up's "Sign in again", end to end on the lax admin side: the browser's href, the login
 * route's authorize request, Identity's answer at the callback, the saved session, and the refund
 * tried again through the BFF's own step-up check. Identity is faked at the token endpoint and the
 * ID token check; everything in lax admin is real.
 */

const NOW_MS = 1_800_000_000_000;
const NOW_S = NOW_MS / 1000;

const config = {
  NODE_ENV: "test",
  publicOrigin: "https://admin.example.com",
  bffInternalOrigin: "https://admin.example.com",
  oidcIssuer: "https://id.example.com",
  oidcInternalIssuer: "https://id.internal",
  oidcClientId: "lax-shop-admin",
  oidcClientSecret: "secret-minimum-length-for-tests",
  shopApiBaseUrl: "http://shop-api.internal",
  redisUrl: "redis://127.0.0.1:6379",
  sessionEncryptionKey: "01234567890123456789012345678901",
  sessionTtlSeconds: 3600,
} as const;

const sessions = createMemorySessionStore();
const cookieStore = new Map<string, { value: string }>();
/** The `auth_time` Identity puts in the next ID token. */
let identityAuthTime = NOW_S;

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

vi.mock("../../../server/container", () => ({
  getShopAdminContainer: () => ({ config, sessions, startStaffLogin, completeStaffLogin }),
}));

vi.mock("@auction/identity-rp", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/identity-rp")>()),
  createFetchTokenEndpoint: () => ({
    requestToken: async (body: URLSearchParams) =>
      body.get("grant_type") === "authorization_code"
        ? { id_token: "id-token", refresh_token: "refresh", expires_in: 3600 }
        : { access_token: "shop-api-token", expires_in: 3600 },
  }),
}));

vi.mock("@auction/identity-contracts/verify", () => ({
  verifyIdentityToken: async () => {
    const pending = JSON.parse(cookieStore.get(SHOP_ADMIN_LOGIN_COOKIE)?.value ?? "{}");
    return {
      subject: "staff-1",
      payload: { nonce: pending.nonce, auth_time: identityAuthTime, sid: "sid-2", acr: "silver" },
    };
  },
}));

const sessionCookie = shopAdminSessionCookie(config);

/** A memory sessionStorage and a browser location, for the client half of the round trip. */
function stubBrowser() {
  const store = new Map<string, string>();
  const assign = vi.fn();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal("window", { location: { assign, search: "?tab=refunds" } });
  return assign;
}

/** The refund tried again through the BFF, with the session the browser now holds. */
function retryRefund() {
  const forward = vi.fn(async () => ({ status: 201, headers: {}, body: new ArrayBuffer(0) }));
  const result = forwardAdminRequest({
    config,
    sessions,
    renewal: { refresh: vi.fn(), verifyIdToken: vi.fn(), exchangeForShopApi: vi.fn() },
    adminApi: { forward },
    clock: { nowMs: () => NOW_MS + 60_000 },
    sessionId: cookieStore.get(sessionCookie)?.value ?? null,
    bffPath: "/api/admin/refunds",
    method: "POST",
    origin: config.publicOrigin,
    csrfHeader: null,
    csrfCookie: null,
    fromServerAction: true,
    body: undefined,
    forwardHeaders: {},
  });
  return { result, forward };
}

/** Browser: "Sign in again"; login route; Identity's authorize page; back at the callback. */
async function signInAgain() {
  const assign = stubBrowser();
  startStepUpReauth("/orders/x");
  const href = assign.mock.calls[0]?.[0] as string;
  expect(href).toBe(
    `/api/auth/login?reauth=1&returnTo=${encodeURIComponent("/orders/x?tab=refunds")}`,
  );

  const login = await import("./login/route.js");
  const toIdentity = await login.GET(new Request(new URL(href, config.publicOrigin)));
  const authorize = new URL(toIdentity.headers.get("location") ?? "");
  // Identity runs a sign-in of its own, at 30 s after the request, and sends the code back.
  vi.setSystemTime(NOW_MS + 30_000);
  const callback = await import("./callback/route.js");
  const back = await callback.GET(
    new Request(
      `${config.publicOrigin}/api/auth/callback?code=code-1&state=${authorize.searchParams.get("state")}`,
    ),
  );
  return { authorize, back };
}

describe("step-up re-authentication round trip", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW_MS);
    cookieStore.clear();
    // The session the person holds: signed in an hour ago, so a refund needs a step-up.
    await sessions.save(
      "old-session",
      {
        subject: "staff-1",
        sid: "sid-1",
        idToken: "id",
        accessToken: "access",
        refreshToken: "refresh",
        accessTokenExpiresAtMs: NOW_MS + 3_600_000,
        authTime: NOW_S - 3600,
        acr: "silver",
      },
      3600,
    );
    cookieStore.set(sessionCookie, { value: "old-session" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("refuses the refund before signing in again", async () => {
    const { result, forward } = retryRefund();
    await expect(result).rejects.toThrow();
    expect(forward).not.toHaveBeenCalled();
  });

  it("signs in afresh, saves the new sign-in time, returns to the page, and the retry goes through", async () => {
    identityAuthTime = NOW_S + 25;
    const { authorize, back } = await signInAgain();

    expect(authorize.searchParams.get("prompt")).toBe("login");
    expect(authorize.searchParams.get("max_age")).toBe("0");
    expect(back.headers.get("location")).toBe(`${config.publicOrigin}/orders/x?tab=refunds`);
    const newSessionId = cookieStore.get(sessionCookie)?.value ?? "";
    expect(newSessionId).not.toBe("old-session");
    expect((await sessions.get(newSessionId))?.authTime).toBe(NOW_S + 25);
    expect(await sessions.get("old-session")).toBeNull();

    const { result, forward } = retryRefund();
    await expect(result).resolves.toMatchObject({ status: 201 });
    expect(forward).toHaveBeenCalledOnce();
  });

  it("refuses an earlier sign-in coming back, keeps the old session, and does not loop", async () => {
    // Identity answered silently from its own session, started an hour ago.
    identityAuthTime = NOW_S - 3600;
    const { back } = await signInAgain();

    const location = new URL(back.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("error")).toBe("reauth_not_fresh");
    expect(location.searchParams.get("returnTo")).toBe("/orders/x?tab=refunds");
    expect(cookieStore.get(sessionCookie)?.value).toBe("old-session");
    expect((await sessions.get("old-session"))?.authTime).toBe(NOW_S - 3600);

    // Tried again, the refund is still refused, and the browser knows it already signed in again,
    // so the step-up says it could not confirm the sign-in rather than sending them round.
    const { result, forward } = retryRefund();
    await expect(result).rejects.toThrow();
    expect(forward).not.toHaveBeenCalled();
    expect(recentStepUpReauth()).toBe(true);
  });

  it("refuses a reauth whose ID token has no sign-in time", async () => {
    identityAuthTime = undefined as unknown as number;
    const { back } = await signInAgain();
    expect(new URL(back.headers.get("location") ?? "").searchParams.get("error")).toBe(
      "reauth_not_fresh",
    );
  });
});
