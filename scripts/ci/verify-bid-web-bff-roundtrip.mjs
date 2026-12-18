#!/usr/bin/env node
/**
 * Exercises the Bid web BFF OIDC login path end-to-end over HTTP.
 * Fails fast with actionable errors when callback/session/token exchange breaks.
 */
import { hostCookieNamePattern } from "./cookie-name-prefix.mjs";
import { describeRejection } from "./http-diagnostics.mjs";
import { completeAuthorization } from "./oidc-authorize-response.mjs";

const webBase = (process.env.WEB_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
const authBase = (process.env.AUTH_BASE_URL ?? "http://localhost:3003").replace(/\/+$/, "");
const apiBase = (process.env.API_BASE_URL ?? "http://localhost:3001").replace(/\/+$/, "");
const email = process.env.BID_BFF_TEST_EMAIL ?? process.env.SHOP_OIDC_TEST_EMAIL;
const password = process.env.BID_BFF_TEST_PASSWORD ?? process.env.SHOP_OIDC_TEST_PASSWORD;

const allowedWebOrigins = new Set([
  webBase,
  "http://localhost:3000",
  "https://test.lax.bid",
  ...(authBase === "https://auth.lax.bid" ? ["https://lax.bid"] : []),
]);
const allowedAuthOrigins = new Set([
  authBase,
  "http://localhost:3003",
  "https://test-auth.lax.bid",
]);

function assertTrustedRedirect(url, allowedOrigins, expectedPath, label) {
  const parsed = new URL(url);
  if (!allowedOrigins.has(parsed.origin)) {
    throw new Error(`${label} redirect origin is not trusted: ${parsed.origin}`);
  }
  if (parsed.pathname !== expectedPath) {
    throw new Error(`${label} redirect path is not trusted: ${parsed.pathname}`);
  }
  return parsed;
}

/** Success callback may land on post-login handoff before the user's next path. */
function isSuccessfulBidCallbackRedirect(status, location, webOrigin) {
  if (status !== 302 && status !== 303) return false;
  if (!location) return false;
  try {
    const url = new URL(location, webOrigin);
    if (url.pathname === "/home") return true;
    if (url.pathname !== "/auth/post-login") return false;
    const next = url.searchParams.get("next");
    return next != null && new URL(next, webOrigin).pathname === "/home";
  } catch {
    return false;
  }
}

if (!email || !password) {
  throw new Error(
    "BID_BFF_TEST_EMAIL and BID_BFF_TEST_PASSWORD (or SHOP_OIDC_* fallbacks) are required",
  );
}

function captureCookies(response, jar) {
  const values =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter(Boolean);
  for (const value of values) {
    const pair = value.split(";", 1)[0];
    const separator = pair.indexOf("=");
    if (separator > 0) jar.set(pair.slice(0, separator), pair.slice(separator + 1));
  }
}

function cookieHeader(jar) {
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

function bidSessionCookieEntry(jar) {
  // Under COOKIE_NAME_PREFIX (the test site) only that environment's cookie counts.
  const sessionCookie = hostCookieNamePattern("lax-bid-session");
  for (const [name, value] of jar) {
    if (sessionCookie.test(name)) return { name, value };
  }
  return null;
}

function assertBidSessionCookie(jar) {
  const entry = bidSessionCookieEntry(jar);
  if (!entry) {
    throw new Error(
      `Bid BFF session cookie missing after callback (cookies: ${[...jar.keys()].join(", ") || "(none)"})`,
    );
  }
  return entry;
}

async function assertHostedLoginEntry() {
  const loginPage = await fetch(`${webBase}/login?next=${encodeURIComponent("/home")}`, {
    redirect: "manual",
  });
  if (loginPage.status !== 307 && loginPage.status !== 308) {
    throw new Error(
      `/login did not redirect to hosted login start (${loginPage.status}); legacy local login may be deployed`,
    );
  }
  const loginStart = loginPage.headers.get("location");
  if (!loginStart) {
    throw new Error("/login redirect omitted Location header");
  }
  const loginStartUrl = new URL(loginStart, webBase);
  if (loginStartUrl.pathname !== "/api/auth/login") {
    throw new Error(`/login redirect path is not /api/auth/login: ${loginStartUrl.pathname}`);
  }

  const beginFromLogin = await fetch(loginStartUrl, { redirect: "manual" });
  const authorizeUrl = beginFromLogin.headers.get("location");
  if (beginFromLogin.status !== 302 || !authorizeUrl) {
    throw new Error(
      `/login -> /api/auth/login did not redirect to authorize (${beginFromLogin.status})`,
    );
  }
  assertTrustedRedirect(
    authorizeUrl,
    allowedAuthOrigins,
    "/api/auth/oauth2/authorize",
    "Hosted login entry authorize",
  );
}

async function assertSsoProbeRouteExists() {
  const probe = await fetch(`${webBase}/api/auth/sso-probe`, { redirect: "manual" });
  if (probe.status === 404) {
    throw new Error("/api/auth/sso-probe returned 404; web deploy is missing silent SSO route");
  }
}

async function main() {
  await assertHostedLoginEntry();
  await assertSsoProbeRouteExists();

  const authCookies = new Map();
  const signIn = await fetch(`${authBase}/api/auth/sign-in/email`, {
    method: "POST",
    redirect: "manual",
    headers: {
      "content-type": "application/json",
      origin: authBase,
    },
    body: JSON.stringify({ email, password }),
  });
  captureCookies(signIn, authCookies);
  if (!signIn.ok || authCookies.size === 0) {
    throw new Error(`Identity sign-in failed: ${await describeRejection(signIn)}`);
  }

  const webCookies = new Map();
  const beginLogin = await fetch(`${webBase}/api/auth/login?next=${encodeURIComponent("/home")}`, {
    redirect: "manual",
  });
  captureCookies(beginLogin, webCookies);
  const authorizeUrl = beginLogin.headers.get("location");
  if (beginLogin.status !== 302 || !authorizeUrl) {
    throw new Error(`Bid BFF login did not redirect to authorize (${beginLogin.status})`);
  }
  assertTrustedRedirect(
    authorizeUrl,
    allowedAuthOrigins,
    "/api/auth/oauth2/authorize",
    "Bid BFF authorize",
  );
  const pendingSession = assertBidSessionCookie(webCookies);
  const expectedState = new URL(authorizeUrl).searchParams.get("state") ?? undefined;

  const authorize = await fetch(authorizeUrl, {
    redirect: "manual",
    headers: { cookie: cookieHeader(authCookies) },
  });
  captureCookies(authorize, authCookies);
  const callbackUri = await completeAuthorization({
    authBase,
    authorizeResponse: authorize,
    cookieHeader: cookieHeader(authCookies),
    onResponse: (response) => captureCookies(response, authCookies),
    requireFirstPartySkip: true,
    expectedState,
  });
  assertTrustedRedirect(
    callbackUri,
    allowedWebOrigins,
    "/api/auth/callback/lax-bid-web",
    "Bid BFF callback",
  );

  const callback = await fetch(callbackUri, {
    redirect: "manual",
    headers: { cookie: cookieHeader(webCookies) },
  });
  captureCookies(callback, webCookies);
  const callbackLocation = callback.headers.get("location") ?? "";
  if (!isSuccessfulBidCallbackRedirect(callback.status, callbackLocation, webBase)) {
    throw new Error(
      `Bid BFF callback failed (${callback.status} -> ${callbackLocation || "(no location)"})`,
    );
  }
  const authenticatedSession = assertBidSessionCookie(webCookies);
  if (authenticatedSession.value === pendingSession.value) {
    const setCookies =
      typeof callback.headers.getSetCookie === "function"
        ? callback.headers.getSetCookie()
        : [callback.headers.get("set-cookie")].filter(Boolean);
    throw new Error(
      `Bid BFF session cookie was not rotated after callback (set-cookie: ${setCookies.join(" | ") || "(none)"})`,
    );
  }

  const me = await fetch(`${webBase}/api/auth/me`, {
    headers: { cookie: cookieHeader(webCookies) },
  });
  const profile = await me.json().catch(() => null);
  if (!me.ok || profile?.authenticated !== true) {
    const detail =
      profile && typeof profile === "object" ? JSON.stringify(profile) : `(non-json ${me.status})`;
    throw new Error(`Bid BFF authenticated profile check failed (${me.status}): ${detail}`);
  }

  const resource = await fetch(`${webBase}/api/bff/users/me`, {
    headers: { cookie: cookieHeader(webCookies) },
  });
  const resourceBody = await resource.json().catch(() => null);
  if (!resource.ok) {
    throw new Error(
      `Bid BFF resource call failed (${resource.status}): ${JSON.stringify(resourceBody)}`,
    );
  }
  if (
    !resourceBody ||
    typeof resourceBody !== "object" ||
    !("data" in resourceBody) ||
    !resourceBody.data ||
    typeof resourceBody.data !== "object" ||
    !("id" in resourceBody.data)
  ) {
    throw new Error("Bid BFF resource response did not contain the authenticated user");
  }
  // The API route accepts only a lax-bid-api resource token carrying bid.read.
  // A successful BFF call therefore proves the exchanged audience/scope contract,
  // while this negative check proves the opaque browser session is not reusable.
  const cookieAsBearer = await fetch(`${apiBase}/users/me`, {
    headers: { authorization: `Bearer ${authenticatedSession.value}` },
  });
  if (cookieAsBearer.status !== 401) {
    throw new Error(
      `Bid API accepted the browser session cookie as a bearer token (${cookieAsBearer.status})`,
    );
  }

  const forgedMutation = await fetch(`${webBase}/api/bff/users/me/preferences/ui/reset-layout`, {
    method: "POST",
    headers: {
      cookie: cookieHeader(webCookies),
      origin: "https://attacker.invalid",
      "sec-fetch-site": "cross-site",
    },
  });
  const forgedBody = await forgedMutation.json().catch(() => null);
  if (forgedMutation.status !== 403 || forgedBody?.error !== "csrf_rejected") {
    throw new Error(
      `Bid BFF accepted a forged-origin mutation (${forgedMutation.status}): ${JSON.stringify(
        forgedBody,
      )}`,
    );
  }

  const logout = await fetch(`${webBase}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: cookieHeader(webCookies), origin: webBase },
  });
  captureCookies(logout, webCookies);
  const logoutBody = await logout.json();
  if (!logout.ok || typeof logoutBody.redirectTo !== "string") {
    throw new Error(`Bid logout did not return an OP redirect (${logout.status})`);
  }
  assertTrustedRedirect(
    logoutBody.redirectTo,
    allowedAuthOrigins,
    "/api/auth/oauth2/endsession",
    "Bid OP end-session",
  );
  const endSession = await fetch(logoutBody.redirectTo, {
    redirect: "manual",
    headers: { cookie: cookieHeader(authCookies) },
  });
  if (endSession.status < 300 || endSession.status >= 400) {
    throw new Error(`Bid OP end-session failed (${endSession.status})`);
  }
  const postLogout = endSession.headers.get("location");
  if (!postLogout) throw new Error("Bid OP end-session omitted its post-logout redirect");
  assertTrustedRedirect(postLogout, allowedWebOrigins, "/", "Bid post-logout");
  const signedOut = await fetch(`${webBase}/api/auth/me`, {
    headers: { cookie: cookieHeader(webCookies) },
  });
  if (signedOut.ok) throw new Error("Bid BFF session remained active after central logout");

  console.log(
    `bid BFF audience/scope roundtrip, cookie-bearer and CSRF rejection, and central logout passed for ${email}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
