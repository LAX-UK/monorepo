Verdict: #1771 at 8750ac455 is ready to merge. It fixes H2 and H3 and adds no new loop; CI verify passes.

# Review: PR #1768 (white-label auction sign-in on auth.lax.bid) at 794d7bb8

Base `release` (production). CI `verify` passes. No local stack run; review is from the code.

## What holds

- Redirects: the token only ever goes to `{ATG_SSO_IDENTITY_URL}/signin-sso`. `redirectUrl` must be our own authorise URL (same origin, same path, no query or hash). `returnUrl` must be https on an allow-listed host with no port and no credentials. WHATWG URL parsing handles backslash, protocol-relative and look-alike hosts. Tenant is an exact match. Bad requests get a 400 and no redirect.
- Token: header `{"alg":"HS256","typ":"JWT"}`, HMAC-SHA256 over the base64url input. Claims match the spec (types, `aud` "whitelabel", `exp` = `iat` + 1800). Values are length/charset checked by one shared rule. Neither the token nor the secret is logged; `onError` logs only the path.
- Who gets a token: suspended accounts never; deletion requested never; missing or unacceptable details go to the details page. The page and the service use the same resolver, and /users/me returns the same fields the service reads, so there is no redirect loop.
- Details form: a server action re-parses the input, writes only through the caller's own PATCH /users/me/profile, rendering goes through React (no raw HTML), and lengths are capped. CSRF is covered by Next's server-action origin check.
- Flag off: routes are not mounted (404). There are no path clashes with `/api/auth/*`, `/.well-known/*` or health. The per-route middleware doesn't leak onto other routes.
- Fail-fast: the env schema refuses to start when the flag is on and any required value is missing or malformed.
- Logout: it validates before signing out. Better Auth `signOut` works without a session, so there is no 500. Cookies are cleared with the configured domain.

## Findings

### H1: an unverified email can be sent as `sub`
`apps/auth/src/atg-sso/sso-service.ts:69-77`. The service issues a token whenever details resolve and never checks `account.emailVerified`. It sends `email_verified: false` and leaves the decision to the platform. The platform matches accounts by email (`atg_customer_id` isn't sent), so a LAX session for an unverified address can be presented as that address. Today `REQUIRE_EMAIL_VERIFICATION` defaults to true in prod, so this is mostly latent. But the variable's own description says it may be set to false during a Postmark outage, and other session paths (phone OTP sign-in for an existing user) don't depend on email state. The web page already refuses unverified users (`requireAuthenticatedUser` sends them to verify-pending), so the service is the only gap.
Fix: when `!account.emailVerified`, redirect to the continue page (step `email_unverified`). The web guard then sends the person to verify-pending, with `next` set back to the continue page. Add a test.

### M1: the session cookie cache lets a revoked session mint tokens for up to 5 minutes
`apps/auth/src/atg-sso/adapters.ts:17`. `getSession` uses Better Auth's cookie cache (`maxAge: 300` in `packages/auth/src/server.ts:330`). After "sign out other devices", a session revoke or a password reset, the cached cookie still resolves to a user for up to 5 minutes, and a fresh 30-minute platform token follows. Suspension is re-read from the database, so it isn't affected.
Fix: `getSession({ headers, query: { disableCookieCache: true } })` for this one lookup.

### M2: forward the parsed URLs, not the raw strings
`apps/auth/src/atg-sso/sso-params.ts:70` and `sso-service.ts:84-89,104`. Validation runs on the parsed `URL`, but the raw query strings go on to the platform and into the logout `Location`. WHATWG parsing strips tab and newline characters and treats `\` as `/`, so the raw value can differ from what was checked. In logout, a value with a stripped control character passes validation and then fails header validation, giving a 500 instead of a 400.
Fix: return `url.href` from the parsers and use those values everywhere downstream. Add tab, newline and backslash cases to the tests.

### L1: rate-limit key trusts the first X-Forwarded-For entry
`apps/auth/src/middleware/auth-rate-limit.ts:103-106`. This is existing code on release, and main has since moved to a client-IP resolver. The new routes share the general 30-a-minute bucket with every `/api/auth/*` call from the same IP. Also, a rate-limited browser navigation gets a JSON body.
Fix: port the resolver when release is rebuilt from main. Optionally, answer the SSO routes with the same plain text as the 400.

### L2: logout leaves LAX web-only state behind
`apps/auth/src/atg-sso/sso-service.ts:98-105`. The web sign-out also clears the acting legal entity and the pending-invite cookie (`apps/web/src/lib/auth/use-logout.ts`). The SSO logout clears only the Better Auth cookies. Server-side checks still apply, so this is housekeeping.
Fix: clear the pending-invite cookie in the logout response, or note the gap.

### L3: GET logout can be triggered cross-site
`/account/logout/` signs out on a top-level GET from any site. The spec requires GET, and the impact is a forced sign-out only. Accept it and record why.

### L4: country comes from the phone, not the person
`packages/validators/src/auctions-sign-in.ts:125-128`. `atg_country_code` is the mobile's country. A UK resident with a foreign mobile is sent that country. This is acceptable for launch. Confirm with ATG that the claim isn't used for tax or shipping.

### L5: an empty `mobile` string hides a verified `phone_number`
`packages/validators/src/auctions-sign-in.ts:120`. `??` doesn't fall back on `""`, so that person is asked for a mobile they already verified.
Fix: `profile.mobile?.trim() || profile.phoneNumber?.trim()`.

### Info
- Staff accounts can get a token (`shell: "any"`). That matches the PR text. Make sure it's intended for the platform.
- Tests cover the main rejection cases, flag-off 404, cookie clearing and the claim set. They don't cover unverified email (H1), the encoding tricks (M2) or logout look-alike hosts on the identity host.
- With the flag off, `/auctions-sign-in` is live but ends at the auth 404. That is harmless.
- The 400 response is unstyled text on the auth host. Fine for an error people should never reach.

## #1769 (prod Terraform for the SSO settings)

- The secret is `sensitive = true` in the variable and `type = "SECRET"` in the app spec, and maps from `secrets.ATG_SSO_SHARED_SECRET`. The other values are GitHub variables. The cross-variable validation needs Terraform 1.9 or later; the pin is 1.9.8.
- It adds only the seven auth env entries and a `plan_only` switch. The drift shown in the plan (region, clamav rule, registry, env rewrite) is not introduced by this PR. The body correctly says not to apply Terraform for this and to patch the auth component's env instead.
- Runbook: `export ATG_SSO_SHARED_SECRET=...` leaves the secret in shell history. Prefer `read -rs ATG_SSO_SHARED_SECRET; export ATG_SSO_SHARED_SECRET`. The spec files hold App Platform's encrypted values, and the runbook removes them.
- `plan (test, ephemeral)` fails on missing Spaces credentials. That failure already exists and is unrelated.

## Recheck at dded190b6 (PR #1768) and 61f565247 (PR #1769)

- H1 fixed: `sso-service.ts` sends an unverified account to the continue page (step `email_unverified`) before any token is built. The web guard sends that person to verify-pending, then back. A test covers it.
- M1 fixed: `adapters.ts` calls `getSession` with `query: { disableCookieCache: true }`. The `Auth` type is widened to match, and Better Auth 1.6.22 supports the flag.
- M2 fixed: `sso-params.ts` forwards only `redirect.href` and `returnTo.href`. Logout uses `parseAllowedLogoutUrl` and redirects to `target.href`. The tests run through the real routes. Tab and backslash-userinfo disguises get a 400. A trailing newline is normalised to a clean `Location` with a 302, not a 500. Authorise with a tab in `returnUrl` gets a 400. The service tests cover the forwarded href and identity-host look-alikes, ports and backslash.
- L2 fixed as far as this host can go: logout appends Set-Cookie expiries for `lax_acting_legal_entity_id`, with and without `Domain=COOKIE_DOMAIN`. Prod web writes that cookie on `.lax.bid` (`NEXT_PUBLIC_COOKIE_DOMAIN`), so the clear matches. The pending-invite cookie is host-only on lax.bid and can't be cleared from auth.lax.bid. It is checked server-side when used, which is acceptable.
- L3 documented in a code comment on `logout`.
- L5 fixed: `mobile?.trim() || phoneNumber?.trim()`, with a test.
- The logout identity-host check now also requires no port. That is fine for the prod identity URL.
- CI: `verify` was still pending at the time of this recheck.

### #1769 at 61f565247
- Defaults, used in both Terraform and the workflow fallbacks: issuer `LAX2026SSO`, tenant `auctions.lax.bid`, identity URL `https://secure-login.globalauctionplatform.com`. GitHub variables still override them. The return hosts default to `auctions.lax.bid`.
- Allow-lists that follow from these values in the #1768 code: `returnUrl` must be `auctions.lax.bid`. A logout redirect may be `auctions.lax.bid` or `secure-login.globalauctionplatform.com` (https, no port, no userinfo). The token only goes to `https://secure-login.globalauctionplatform.com/signin-sso`.
- The runbook now reads the secret with `read -rs`. The tenant and identity values are marked "ATG to confirm". The app itself has no defaults; it takes these values from the auth env that the runbook patch sets.
- Checks: `verify` and the prod plans pass. `plan (test, ephemeral)` fails on missing Spaces credentials, which is unrelated.

## Follow-up on release after merge (5e9ded4c9): staff accounts and two-step

1. Release has no required two-step policy. Two-step there is the user's own choice, through Better Auth `twoFactor` (`packages/auth/src/server-plugins.ts:119`). Nothing is gated on `/oauth2/authorize` either; main's staff gate isn't on release.
2. A pending challenge holds no session: the twoFactor hook removes the session cookie from `/sign-in/email`, `/sign-in/username` and `/sign-in/phone-number` until the code is entered, so `/account/authorise/` treats that person as signed out. Magic link and social sign-in never ask for the second step. That is true of every release surface (web and OIDC too), not just this route.
3. Staff can get a token today, on any session.

### H2: refuse tokens for staff accounts
A LAX Auctions bidder should be a client account; a staff identity on the auction platform mixes duties. Fix:
- `apps/auth/src/atg-sso/adapters.ts:36-47`: select `role` and `staffRole`.
- `apps/auth/src/atg-sso/sso-service.ts:65`: after the suspended check, if `role !== "client"` or `staffRole != null`, redirect to a web notice (step `staff_account`) and issue no token.
- Add a test.

This is the owner's policy call, but the safe default is to refuse.

### H3: a one-sided session can loop for up to 5 minutes
Since M1, the auth service reads the session row, while the API (`apps/api/src/infrastructure/better-auth-authenticator.ts:9`) still accepts the 5-minute cookie cache. After a revoke or password reset, the chain runs: authorise sees no session, sends the person to `/login`, `redirectIfAuthenticated` sees the cached session and sends them to `/auctions-sign-in`, which goes back to authorise. That repeats until the browser stops it or the cache expires.
Fix: at `sso-service.ts:58-63`, on `sign_in_required`, append `sessions.signOut(headers)` Set-Cookie values (deletes the stale session and cookie-cache cookies) to the redirect. Route it like logout and add a test.

## Recheck: PR #1771 at 8750ac455 (base release)

- **H2 fixed.** The adapter derives `staff = role !== "client" || staffRole != null` (roles are `staff` and `client`). The service checks it after the suspended check and before email, details or token. It sends the person to the continue page with step `staff_not_allowed`. The continue page tests the same rule with `canSignInToAuctions` (`role === "client" && !staffRole`, using /users/me fields read from the same database). It shows a staff notice and never redirects back to authorise, so there is no loop. An unverified staff account goes to verify-pending first, then sees the notice.
- **H3 fixed.** `sign_in_required` attaches the `signOut` Set-Cookie values, which clear the session token, cache and remember cookies on the shared domain. The route appends them to the 302. The next `/login` then sees no session and shows the form, so there is no bounce. Calling `signOut` for a visitor who has no cookie is harmless, since Better Auth handles it.
- **Flag off:** behaviour is unchanged. The changes sit only in the routes that aren't mounted and on `/auctions-sign-in`. The diff against release is 9 files, with no unrelated drift.
- **Tests:** they cover the staff refusal, the cookie-clearing service call, the route sending its Set-Cookie headers, and the web predicate for both `role` and `staffRole`. They are real assertions on the outcomes.
- **CI:** `verify` passes.
