# Audit: sign-in and LAX Account before the production launch

- **Target:** `origin/main` at `c334af8f`, audited 2026-11-24.
- **Method:** read-only. I read the code and ran the existing tests. Where it helped, I wrote scratch repro tests; they are not committed.
- **Cutover doc:** `docs/design/bid-production-cutover.md`, read from the PR #1702 head.
- **Scope:**
  - `apps/auth`, `packages/auth`, `packages/identity-*`
  - `packages/db/src/scripts/configure-oidc-clients.ts`
  - `apps/account`
  - the Bid BFF in `apps/web` (`src/lib/bff`, `src/app/api/bff`, `src/app/api/auth/*`, `src/lib/auth`)
  - `apps/ws` auth
  - API token validation (`apps/api/src/infrastructure/jwt-authenticator.ts`, `middleware/*auth*`, `middleware/rate-limit.ts`)

## Summary

The existing suites pass. With Postgres and Redis running, the integration tests pass too. The design is careful in most places:

- Account calls are bound to the subject.
- Step-up is enforced by the issuer, not the browser.
- PKCE, state and nonce are handled correctly.
- Session cookies are `__Host-` and encrypted at rest.
- Back-channel logout is replay-protected.
- The audience allowlists are exact.

Three issues should block the launch:

1. **Recovery (backup) codes always fail in production.** The at-rest encryption wrapper does not cover the adapter call Better Auth uses to use up a code. Anyone who loses their authenticator cannot sign in. I reproduced this against Postgres with the production adapter stack.
2. **Every Bid visitor shares one API rate-limit bucket.** The BFF forwards the visitor's address only for `/time`. The API therefore sees the web server's address for all other BFF traffic, including bids, and keys a 120-per-minute limit on address plus path. Normal load in a busy live sale, or a trivial flood, returns 429 to every bidder. The doc's single-web-instance requirement (section 5.5) means one bucket for the whole platform.
3. **The staff and organisation 2FA policy is bypassed on first sign-in.** The gate runs only on a direct `GET /oauth2/authorize`. When the authorize request resumes after sign-in (through the provider's login-prompt after-hook), the authorisation code is issued without the gate. No relying party checks `acr`. A second bypass exists for `prompt=none` with a `silver` acr request. Both are reproduced.

There are also a P1 open redirect in Bid's `next` handling, and a missing step-up on the legacy phone-number endpoint. Several production settings are not checked at start-up, and some are missing from cutover doc section 4.

## Findings

Severity scale:

- **P0:** blocks the launch, or bypasses a security control.
- **P1:** a real security or correctness bug.
- **P2:** hardening, or a minor issue.

Repro files lived in this session's scratchpad. The text below describes each one so it can be rebuilt.

### P0-1: Backup codes return 409 in production because the at-rest envelope breaks Better Auth's compare-and-swap

**Where**
- `packages/auth/src/adapter-at-rest.ts:141` builds the wrapper as `{ ...adapter, create, findOne, findMany, update, updateMany, delete, deleteMany, transaction }`. `incrementOne`, `consumeOne` and `count` pass through unwrapped.
- `apps/auth/src/infrastructure/build-drizzle-database.ts:61-66` applies the wrapper whenever an envelope exists.
- `AUTH_DEK_KEY` is required in production (`apps/auth/src/env.ts`, production refine), so the wrapper is always on there.

**Failure**
1. `POST /api/auth/two-factor/verify-backup-code` reads the row with `findOne`. The wrapper returns the decrypted `backupCodes`.
2. Better Auth then marks the code as used with `adapter.incrementOne({ where: [id, backupCodes == <decrypted value>] })` (`better-auth/dist/plugins/two-factor/backup-codes/index.mjs:193-203`).
3. The column actually holds the sealed `v1:…` value, so nothing matches. `incrementOne` returns null and Better Auth throws `CONFLICT`.

Every recovery-code sign-in and every recovery-code step-up therefore fails.

**Proof**
- **Postgres repro:** I built the auth instance from the real `createAuth` and the real `buildDrizzleDatabase(identityDb, envelope)` against migrated Postgres. It enables 2FA, signs in again, and verifies the first backup code.
  - Without the envelope: `200`.
  - With the envelope: `409 {"message":"Failed to verify backup code. Please try again."}`.
- **Memory-adapter repro:** with `wrapAuthDatabaseAdapter` it gives the same result. The stored value has the prefix `v1:`.
- **Tests:** no existing test verifies a backup code through the wrapped adapter.

**Fix**
- Wrap `incrementOne`, and for safety `consumeOne` and `count`, in `adapter-at-rest.ts`:
  - seal `set` fields with `encryptFields`;
  - for `twoFactor` where clauses on `backupCodes` or `secret`, read the raw row with the inner adapter;
  - check that `open(raw) === whereValue`, and substitute the raw sealed value into the where clause.
- This keeps the compare-and-swap, so a code still cannot be used twice.
- Add an integration test with the envelope on: the first use succeeds and the second use of the same code fails.

### P0-2: All BFF-proxied API traffic shares one rate-limit bucket per path, including bid placement

**Where**
- `apps/web/src/app/api/bff/[...path]/route.ts:44-53` forwards the visitor address (`visitorIpHeadersFor`) only when the path is `/time`.
- The proxy header allowlist (`apps/web/src/lib/bff/proxy-policy.ts:75-90`) has no forwarding or client-IP header.
- `apps/api/src/middleware/rate-limit.ts:39-41` keys on `rl:${clientIp}:${path}` with 120 per 60 seconds. A per-session key is used only for `/users/me` and `/legal-entities/me`.
- `apps/api/src/app.ts:172-204` mounts the limiter on `/bids/*`, `/lots/*`, `/sales/*`, `/users/*`, `/payments/*`, `/kyc/*`, `/admin/*`, `/legal-entities/*` and more. It runs before authentication.
- Browser bids go through the BFF: `apps/web/src/lib/data/http/bids.ts` uses `getBrowserHc()`, whose base is `/api/bff` (`lib/api/client-api-base.ts:3`).

**Failure**
- For BFF calls, `clientIpOf` resolves to the web server's egress address, or to the "unknown" sentinel.
- Every visitor therefore shares one bucket for `POST /bids`, and one per lot for its history and detail paths.
- More than 120 bids per minute across the platform, which is realistic in a busy live sale, gives every bidder a 429.
- Anyone can also exhaust the bucket with unauthenticated requests through the BFF, because the limiter runs before the 401.
- The comment at `rate-limit.ts:9-12` already states this problem, but only the two session-read paths were fixed.
- Cutover doc section 5.5 requires **one** web instance, so there is exactly one bucket.

**Proof:** a code trace (above). The BFF agent also ran a Hono scratch check that `app.use("/bids/*")` matches `POST /bids`.

**Fix**
- Always send `visitorIpHeadersFor(resolveVisitorIp(request.headers))` from the BFF route. This needs `API_SSR_CLIENT_IP_TOKEN` on both web and API; see P1-5.
- For requests with a bearer token, key the limit per subject or session rather than per address.
- Add a test that two visitors' BFF requests get different limiter keys.

### P0-3: Staff and organisation 2FA policy is not enforced when authorize resumes after sign-in

**Where**
- `apps/auth/src/infrastructure/two-factor-authorize-gate.middleware.ts:71-76` runs the gate only for a direct request whose path is `/api/auth/oauth2/authorize`.
- With no session, the OIDC provider stores the request in its signed `oidc_login_prompt` cookie and sends the person to `/login`.
- After any endpoint sets a session (`/sign-in/email`, magic-link verify, email-verify auto sign-in), the provider's after-hook calls `authorize()` internally (`better-auth/dist/plugins/oidc-provider/index.mjs:203-232`). It returns `{redirect:true, url:"<rp callback>?code=…"}`.
- `apps/auth/src/container/create-auth-request-handler.ts:188-201` deliberately binds codes found in sign-in responses, but never consults `readTwoFactorRequirement`.
- The hosted page then follows that URL.

**Failure**
- A person whose staff role, or whose organisation, requires 2FA but who has not enrolled signs in with a password only.
- They get an authorisation code for the client they were sent from, including `lax-bid-web` and `lax-shop-admin`. They are never sent to `/two-factor/setup`.
- Neither `apps/web`, `apps/api`, `packages/identity-rp` nor shop-admin checks `acr` or MFA state. A grep for `acr`, `silver` and `mfaCompleted` across `apps/web/src`, `apps/api/src` and `packages/identity-rp/src` finds no enforcement.
- So the policy and its admin switch protect nothing on a first sign-in. People already enrolled are still challenged by Better Auth's two-factor plugin.

**Proof:** a scratch test using the real `createAuth`, the real `createOidcClientPolicyMiddleware` and the real gate, with the requirement set to staff/required. Output:

```text
authorize (no session): 302 https://auth.test/login?...
sign-in: 200 {"redirect":true,"url":"https://test-shop-admin.lax.bid/api/auth/callback?code=…&state=st"}
authorize (with session): 302 https://auth.test/two-factor/setup?...&required_by=staff   <- gate only applies here
```

**Fix**
- Enforce at the token endpoint. The code is already bound to its identity session by `captureAuthorizationSession`, so refuse the exchange when the subject's requirement is `required` and the bound session has no `mfaCompletedAt`. This covers every way a code is issued.
- Additionally, in the request handler, when a non-authorize response carries a code for a subject that needs 2FA, replace it with a redirect back to `GET /oauth2/authorize?<prompt params>` so the gate runs.
- Add a test for the resumed-authorize path.

### P1-1: Open redirect in Bid's `next` handling: control characters pass `isSafeNextPath`

**Where**
- `apps/web/src/lib/auth/safe-next-path.ts:4-36` rejects `//`, `\` and their percent-encoded forms. It does not reject ASCII control characters.
- The WHATWG URL parser strips tab, CR and LF. So a path that has such a character between its two leading slashes passes the check, and then `new URL(path, origin)` resolves it to a foreign host.
- The identity-rp equivalent (`packages/identity-rp/src/safe-return-path.ts`) does reject control characters.

**Sinks**
- `apps/web/src/app/api/auth/sso-probe/route.ts:10-12` → `lib/auth/silent-sign-in/sso-probe-guard.server.ts:19-29` → `resolvePublicOriginUrl` (`lib/bff/public-origin-url.server.ts:12`). This is an immediate 302 for anyone with a Bid session cookie, or whose silent gate is closed.
- Login → `/auth/post-login` → `window.location.replace` (`components/auth/post-login-handoff.tsx`).
- The callback's `redirectSilentGuest`.

**Proof:** a scratch vitest in `apps/web` using the real `isSafeNextPath`, checking the values `"/\t/…"`, `"/\n/…"` and `"/\r\n/…"`. All three return `safe=true` and resolve to `https://<other host>/`; 3 of 3 assertions passed.

**Impact:** phishing redirects off `lax.bid`, including straight after a genuine sign-in. Tokens are not exposed, because `redirect_uri` is fixed.

**Fix:** reject any code point below `0x20` and `0x7f`, both raw and after each decode step. Also assert that `new URL(v, base).origin === base`, or reuse `safeRelativeReturnPath`. Add test cases for the control-character forms.

### P1-2: `prompt=none` with `acr_values=…silver` turns the 2FA gate off

**Where:** `two-factor-authorize-gate.middleware.ts:80-83` (`if (requestsSilver && silent) { await next(); return; }`).

**Failure**
- For a signed-in person whose policy requires 2FA but who has no `mfaCompletedAt`, adding both parameters to an authorize URL skips the gate.
- The provider then issues a code silently.
- The ID token honestly says `acr` bronze (`apps/auth/src/services/oidc-session-claims.ts:38`), but no relying party checks it (see P0-3).

**Proof:** the same scratch test as P0-3:

```text
authorize prompt=none acr=silver (with session): 302 https://test-shop-admin.lax.bid/api/auth/callback?code=…
```

**Fix:** remove the early return. The existing silent branch already answers `interaction_required` when the step is not `pass`. Add a test.

### P1-3: The legacy Better Auth phone endpoints change the verified phone with no recent sign-in

**Where**
- `packages/auth/src/plugins/jwt-oidc.ts:183-188` still mounts `buildPhoneNumberPlugin` and `buildPhoneNumberGuardPlugin`.
- The guard (`packages/auth/src/phone-number-plugin.ts:98-110`) requires only *some* issuer session. It then forces `updatePhoneNumber = true`, so Better Auth writes `phoneNumber` and `phoneNumberVerified: true` to the user.
- The API reads that number for telephone bidding (`apps/api/src/infrastructure/identity-telephone-booking-user-phone.reader.ts`).

**Failure**
- Anyone holding an old issuer session cookie can replace the person's verified mobile with a number they control.
- They never meet the 5-minute step-up that Account's path enforces (`apps/auth/src/services/account-phone.service.ts:60,82,119`).
- Telephone-bidding calls would then go to that number.
- Nothing in the repo calls these endpoints any more.

**Fix:** remove both plugins, or add `/phone-number/send-otp` and `/phone-number/verify` to `DISABLED_AUTH_ENDPOINT_PATHS` (`packages/auth/src/contracts.ts`). Add a test that they return 404.

### P1-4: The auth rate limits become global when `AUTH_TRUSTED_PROXY_CIDRS` is unset (depends on configuration)

**Where**
- `apps/auth/src/env.ts:85-97` defaults the setting to `[]`, with no production check.
- `apps/auth/src/infrastructure/client-ip.ts` then uses the TCP peer, which is the ingress.
- The sign-in, forgot-password, magic-link and registration per-IP limits (`packages/auth/src/contracts.ts`) then share one bucket.
- `AUTH_TRUSTED_PROXY_HOPS` silently falls back to `1` when given an invalid value (`env.ts:112-115`).

**Failure:** one client can lock everyone out of sign-in and password reset. The doc (section 4.1) calls this setting "required behind a reverse proxy", but nothing enforces that.

**Fix:** in production, require the setting to be non-empty, and reject an invalid hop count, both at start-up.

### P1-5: Cutover doc section 4 omits the API's client-IP settings, so per-visitor limits collapse after the P0-2 fix too

- `API_SSR_CLIENT_IP_TOKEN` (`apps/api/src/env.ts:448`, read by `apps/web/src/lib/http/visitor-ip.server.ts:14`) must be the same value on api and web. Without it, the API ignores `x-lax-client-ip`, and every SSR or BFF call is counted against the web server's address.
- `API_TRUSTED_PROXY_CIDRS` and `API_TRUSTED_CLOUDFLARE_PROXY_CIDRS` (`env.ts:433`) are also missing from section 4.1.

**Fix:** add all three to the api and web tables in section 4.1, and to the "must come from auction-infra" list.

### P2-1: `optionalAuth` accepts any `lax-bid-api` token regardless of scope; the issuer can also mint unscoped `lax-bid-api` JWTs

**Scope check**
- `apps/api/src/middleware/optional-auth.ts:20-30` sets the user with no scope check, unlike `require-auth.ts:34-44`.
- `lax-account-web` and `lax-shop-admin` can obtain `lax-bid-api` tokens with narrow scopes (`packages/identity-contracts/src/clients.ts:96,199`). On optional-auth routes, such as sales and lots catalogue reads (including staff views) or contact enquiries, those tokens act as the full user.

**Unscoped JWTs**
- Better Auth's `jwt()` plugin (`packages/auth/src/plugins/jwt-oidc.ts:72-95`) keeps `GET /api/auth/token` and the `set-auth-jwt` header enabled.
- The JWTs it mints have `aud = DEFAULT_JWT_AUDIENCE = "lax-bid-api"` (`packages/identity-contracts/src/claims.ts:4`), with no scope and no `sid`, and `typ: JWT`.
- `verifyIdentityToken` (`packages/identity-contracts/src/verify-token.ts:36-49`) does not check `typ`. These JWTs therefore pass `optionalAuth`, and a sid-based revocation does not reach them.

**Fix**
- Require `bid.read` in `optionalAuth`, or stay anonymous without it.
- Require `typ: at+jwt` for resource-server verification in the API and WS.
- Disable `/token` and set `disableSettingJwtHeader`, or give the plugin a distinct audience.

### P2-2: The BFF reads a non-`__Host-` cookie name as a fallback in production

**Where:** `apps/web/src/lib/bff/session-cookie.constants.ts:24-38` accepts `lax-bid-session` when `__Host-lax-bid-session` is absent.

**Failure:** a compromised or XSS'd `*.lax.bid` subdomain can set a domain-wide `lax-bid-session` and force a victim into another session. A host-only clear cannot remove a domain cookie. This weakens the guarantee in doc section 5.3 ("host-only `__Host-lax-bid-session`").

**Fix:** in production, read only the `__Host-` name.

### P2-3: A cross-site GET can end a signed-in Bid session

**Where**
- `apps/web/src/app/api/auth/callback/lax-bid-web/route.ts` (about lines 104 and 119) calls `sessions.invalidate(id)` on whatever session the cookie names when the callback has an `error`, or when state does not match. That includes an authenticated session, not only a pending one.
- `/api/auth/login` swaps an authenticated cookie for a pending one (`lib/bff/start-bid-authorization.server.ts:40-60`).

**Fix:** invalidate only `kind === "pending"` sessions. Require `Sec-Fetch-Site` to be `same-origin` or `none` to start a login.

### P2-4: WS sockets outlive their tokens

**Where**
- `apps/ws/src/index.ts:107-170` checks `exp` only at the handshake.
- `ticketUser` and `privilegeToken` are cached for the life of the socket (`handlers/socket-handler-registry.ts:99-125`).

**Failure**
- A bearer socket on `ws-mobile` stays in its `user:` room after its token expires or the person logs out. Revocation exists only through the BFF's back-channel publish.
- The 15-minute privilege token expires silently, so `join_saleroom` stops joining `display:` rooms. This fails closed.

**Fix:** store `exp` on the socket and disconnect or re-ticket when it passes.

### P2-5: Production settings that fail at runtime, not at start-up

**ws**
- `apps/ws/src/env.ts:6-10`: `OIDC_ISSUER_URL`, `API_URL` and `REDIS_URL` default to localhost, with no production check. This matches doc section 4.1.

**web**
- `apps/web/src/lib/bff/config.server.ts` is lazy, and the 32-byte key format is checked only on the first encryption (`session-store.server.ts:313-320`).
- `NEXT_PUBLIC_SITE_URL` silently defaults to `https://lax.bid`.
- `/api/health/ready` does catch a missing secret or Redis.

**account**
- `apps/account/src/server/container.ts:96-99` loads config on the first request.
- The Docker health check probes `/health/live` (`apps/account/Dockerfile:38-39`), which never loads config. A missing `OIDC_CLIENT_SECRET_LAX_ACCOUNT_WEB`, or a short `LAX_ACCOUNT_SESSION_ENCRYPTION_KEY`, therefore gives a "healthy" container that answers 500 to every request.
- `publicOrigin` defaults to `https://account.lax.bid`, and `REDIS_URL` defaults to `127.0.0.1` (`config.ts:29-31,44`).
- If the App Platform spec also probes `/health/live`, treat this item as P1.

**auth**
- `REDIS_URL` defaults to localhost with `maxRetriesPerRequest: null` (`create-auth-infra.ts:35`), so commands queue forever.
- `REQUIRE_EMAIL_VERIFICATION=false` is accepted in production.
- `TURNSTILE_SECRET_KEY` without `TURNSTILE_SITE_KEY` makes magic-link sign-in fail at runtime: a token is required but no widget is shown (`sign-in-turnstile-gate.ts:96-115`).

**api**
- `ALLOW_LEGACY_LAX_API_AUDIENCE=true` is accepted in production, with no expiry (`apps/api/src/env.ts:162-164`).

**Fix:** add production refines for these settings, call `loadLaxAccountConfig()` and `bffConfig()` with the key decoded in `instrumentation.register()`, and point the platform health checks at `/health/ready`.

### P2-6: The OIDC client registry writes localhost and test URIs into production

**Where**
- `packages/identity-contracts/src/clients.ts:56-64` (and the same for every client) registers `http://localhost:*` and `https://test*.lax.bid` redirect and post-logout URIs.
- `configure-oidc-clients.ts:93` writes them unfiltered.
- `apps/auth/src/middleware/oidc-client-policy.ts` and the RP-initiated logout route accept them.

**Failure:** the production issuer will deliver codes and `state` to test or localhost callbacks. The client secret and PKCE limit the impact.

**Also in this script**
- The production guards key on `NODE_ENV` only. If the script runs without `NODE_ENV=production`, subsetting is allowed and HTTP back-channel URIs are allowed (`:64-79`).
- It updates clients one at a time with no transaction, so a missing secret part-way leaves a mix of old and new rows.

**Fix**
- Filter the URIs by environment in the script and in the client policy.
- Key the guards on `APP_ENV`.
- Wrap the loop in a transaction, and check every secret before the first write.

### P2-7: Account races and abuse

**Refresh can bring back a signed-out session**
- `apps/account/src/server/application/revalidate-account-session.ts:36-49` saves unconditionally after a refresh. The Redis store uses a plain `SET` and re-indexes the session (`redis-session-store.ts:95-106`).
- A logout or back-channel logout that lands while a refresh is in flight is therefore undone until the new access token expires.
- **Proof:** a scratch vitest against the real `revalidateAccountSession` and the memory store. It holds the token call, deletes the session, then releases the call. Result: `after sign-out + refresh: new`.
- `exchange-resource-token-provider.ts:46-55` has the same gap.
- **Fix:** write only if the key still exists (`SET XX` or Lua), or check a tombstone.

**SMS budget can be burned without step-up**
- `apps/auth/src/routes/account-contact.routes.ts:150-169` spends the per-number SMS budget (3 per hour) *before* the step-up check.
- Any stale session can keep a victim's number rate-limited, which blocks telephone-bidding verification.
- **Fix:** charge the budget after the step-up check, and only when an SMS is actually sent.

**`?resume=` runs the data export on page load**
- On `account/privacy/download`, `?resume=request` or `?resume=download` runs the action on mount (`data-export-request-button.client.tsx:66-70`, `data-export-ready-actions.client.tsx:31-36`). This is a state change triggered by a GET.
- **Fix:** bind `resume` to a nonce in the pending-login cookie, or require a click.

**Cancelling an email change does not revoke its links**
- The tokens have no per-flow nonce (`apps/auth/src/lib/email-change-token.ts`). A later change to the same address revives the earlier links.
- **Fix:** add a stored nonce to the token.

**Email change reveals registered addresses**
- Starting an email change says whether the address is registered (`account-contact.vm.ts:77`). It needs a recent sign-in and is limited to 5 per hour.

**No server-side absolute session lifetime**
- Every save resets the TTL to 7 days (`redis-session-store.ts:101`).
- Only step-up callbacks discard the replaced session (`callback/route.ts:91-97`).

**Selling writes and payout sessions need no recent sign-in (uncertain)**
- shop-api has no `auth_time` check on these routes (`selling-actions.server.ts`).
- Stripe probably challenges bank-detail changes itself. I did not verify this against a live account.

### P2-8: Other issuer hardening

**Session IP headers**
- `packages/auth/src/server.ts:348` sets Better Auth's session IP headers to `cf-connecting-ip`, `do-connecting-ip` and `x-forwarded-for`, not to the peer-verified trusted header.
- Stored session IPs, which are shown in the devices list and the subject export, can be spoofed if the origin is reachable without going through the proxy.

**2FA policy toggle credential**
- The staff 2FA policy toggle (`apps/auth/src/routes/internal-two-factor-policy.routes.ts:84-94`) uses the shared `IDENTITY_MACHINE_*` credential and trusts the `actorSubjectId` in the body.
- It sends no security notice or alert when the policy changes.
- Staff email change and data requests already have their own credentials; this route should too.

**Password-checking two-factor endpoints**
- `/two-factor/enable`, `/two-factor/disable` and `/two-factor/get-totp-uri` check a password, but get only the general per-IP budget (`auth-rate-limit.ts:72`).

**Lost protective headers on proxied responses**
- BFF-proxied responses drop the API's `x-content-type-options`, CSP and `x-frame-options` (`proxy-policy.ts:102-114`).
- `/api` is outside the middleware matcher (`middleware.ts:207`).
- Content types are clamped today, so I found no XSS. Force `nosniff` and `CSP: sandbox` on proxied responses.

**BFF token service**
- A session whose refresh was rejected is not invalidated, so it keeps calling the issuer (`token-service.server.ts:133-138`).
- Single-scope requests make the cached token flip between `bid.read` and `bid.write`, which forces an exchange and a lock on each switch.

**Token exchange**
- Token exchange checks that the subject is active, but not that the session id is live (`apps/auth/src/services/token-exchange.service.ts:111-118`). Impact is uncertain.

## Where the code contradicts the cutover doc (sections 1, 4, 5)

| Doc says | Code | Effect |
| --- | --- | --- |
| §1.2: "Sign-in and bidding need only auth, web (the BFF) and api." | Recovery-code sign-in is broken (P0-1). 2FA policy is not enforced (P0-3). | Sign-in for 2FA users depends on authenticator apps only. |
| §4.1 auth: `AUTH_TRUSTED_PROXY_CIDRS` "required behind a reverse proxy" | No production check; defaults to `[]` (P1-4). | Silent global rate-limit buckets. |
| §4.1 auth: `API_INTERNAL_BASE_URL` "in practice yes" | Fail-fast: the localhost default is rejected in production (`apps/auth/src/env.ts:281-294`). | Doc understates it (harmless). |
| §4.1 api/web: no client-IP settings | `API_SSR_CLIENT_IP_TOKEN` and `API_TRUSTED_*_CIDRS` are needed for per-visitor limits (P0-2, P1-5). | Shared buckets. |
| §4.1 web: secret "throws on the first sign-in, not at start-up" | Also caught by `/api/health/ready` (through `bffConfig`), but key *format* is checked only on first encryption (P2-5). | Partly inaccurate. |
| §5.3: Bid session is host-only `__Host-lax-bid-session` | A non-`__Host-` fallback name is also read in production (P2-2). | Host-only guarantee weakened. |
| §5.5: one web instance | With P0-2, one instance means one rate-limit bucket for every Bid visitor. | Makes P0-2 worse. |
| §1.2: `configure-oidc-clients.ts` "refuses `OIDC_CLIENT_IDS` subsetting in production" | Only when the script's own `NODE_ENV=production`. It also registers localhost and test URIs in production (P2-6). | Partly true. |

Confirmed as the doc states:
- ws `OIDC_ISSUER_URL` has a localhost default and no production check.
- `docker-compose.prod.yml:211-212` still uses `OIDC_ISSUER` and `JWKS_URL` for ws.
- `SHOP_API_INTERNAL_BASE_URL` unset blocks deletion, failing closed.
- Auth production refines for `SHOP_ORIGIN`, `LAX_ART_ORIGIN`, `SHOP_ADMIN_ORIGIN` and `IDENTITY_MACHINE_*` exist (`apps/auth/src/env.ts:245-330`).
- `JWT_AUDIENCE` defaults to `lax-bid-api`.
- Better Auth cookies are host-only.

## Checked and correct

**Bid BFF**
- Sessions are encrypted at rest (AES-256-GCM with a random IV) under fingerprinted keys, with 256-bit ids.
- The session id rotates on login, through an atomic Lua script.
- The logout-versus-login race is closed by a revocation marker.
- `state` is compared timing-safely, the nonce is bound, PKCE uses S256, and the pending session is single-use.
- ID tokens are RS256 only, with exact `iss` and `aud`.
- The refresh lock has fencing.
- Back-channel logout checks `typ`, `iss`, `aud`, `iat`, events and the absence of a nonce, and treats `jti` as single-use.
- Logout requires POST plus an exact Origin.
- The proxy enforces a root allowlist, rejects dot segments, strips cookies, allowlists response headers and does not follow redirects.
- Unsafe methods need an exact Origin plus `Sec-Fetch-Site`.
- The WS ticket is single-use (GETDEL) and lasts 60 seconds.

**Acting organisation**
- `X-Legal-Entity-Id` is validated against active membership on the server.
- Staff impersonation needs a matching session row tied to the actor (`apps/api/src/middleware/require-legal-entity-context.ts:29-75`).

**API tokens**
- RS256 only, with exact `iss` and a single string `aud`, and 5 seconds of clock skew.
- JWKS is cached, with stale-while-revalidate and a bounded refetch on an unknown kid.
- Roles come from the database, not from claims.
- `requireAuth` enforces scopes.
- Tokens from `lax-shop-web` and `lax-art-web` cannot reach the API or WS.
- WS needs `aud=lax-ws` plus `bid.read`, and the privilege token's `sub` and `sid` must match.

**Token exchange:** confidential clients only. The subject token's `aud` must equal the client, `typ` must match, and the resource and scope must be in both allowlists.

**Account**
- The subject comes only from introspecting the person's own access token (`apps/auth/src/routes/account-caller.ts:74-101`).
- Address and session reads and writes are scoped to the subject (no IDOR).
- Step-up uses the server-side session `createdAt` and the exact `sid`. It covers rename, email, phone, addresses, password, backup codes, sign-in methods, device sign-out and deletion.
- Return paths are relative only, with control characters rejected.
- Login and pending cookies are `__Host-` and HMAC-signed.
- Phone OTP goes through Twilio Verify, with a unique partial index on the verified number. The fixed code exists only in dev and test.

**Issuer**
- Hosted return URLs are restricted to exact issuer paths or registered callbacks.
- Better-call routing returns 404 for trailing slashes, `//` and `%2F`, so `disabledPaths` and rate-limit matching cannot be dodged.
- `resolveClientIp` ignores forwarding headers from untrusted peers.
- TOTP brute force is bounded by Better Auth's lockout plus per-challenge counters.
- Password reset revokes sessions and tokens.
- RP-initiated logout validates `id_token_hint` fully and matches the redirect exactly.
- `/oauth2/register` is blocked.
- `/two-factor/disable` is refused while policy requires 2FA, failing closed.
- Code binding re-reads the session with the cookie cache off.

## Test gaps (flows with no automated test)

**Issuer**
- Verifying a backup code through the envelope-wrapped adapter, and that a second use fails (P0-1).
- Authorize resumed through `oidc_login_prompt` for a policy-required, unenrolled subject (P0-3).
- `prompt=none` plus `acr_values=silver` (P1-2).
- Start-up rejection of missing or paired production settings: trusted proxy CIDRs, Turnstile pair, Redis, ws env, legacy audience.
- `/phone-number/send-otp` and `/phone-number/verify` under a stale session (P1-3).
- The order of the per-number SMS limit relative to step-up.
- Email-change links replayed across a cancelled flow.

**Bid BFF and API**
- `isSafeNextPath` with control characters (P1-1).
- Rate-limit keying for BFF traffic, and visitor-IP forwarding on non-`/time` paths (P0-2).
- `optionalAuth` with a narrow-scope or `typ: JWT` token.
- The production cookie-name fallback.
- The callback with junk parameters against an authenticated session.
- Session cleanup after a refresh rejection.

**ws:** token expiry or revocation on a live socket.

**Account**
- The refresh-versus-logout race.
- `api/auth/backchannel-logout/route.ts`.
- `?resume=` auto-run.
- Config validation and readiness at start-up.
- No E2E for email change, phone verification, addresses, deletion or the step-up popup.

**Integration tests are skipped by default:** 27 integration files in `apps/auth`, one in `identity-db`, and the account Redis store contract skip without `DATABASE_URL` or `REDIS_URL`. CI must provide both.

## Commands run

```sh
git config --global user.name mahmoudamrspace && git config --global user.email mahmoudamr.space@gmail.com
git fetch origin main && git checkout origin/main        # c334af8f
git fetch origin refs/pull/1702/head:pr1702              # read docs/design/bid-production-cutover.md
pnpm install --frozen-lockfile
# First run without building deps: only module-resolution failures (missing dist/), no assertion failures
pnpm turbo run build --filter='@auction/auth-app^...' --filter='@auction/account^...' \
  --filter='@auction/ws^...' --filter='@auction/identity-db^...' --filter=@auction/auth --filter=@auction/identity-rp
pnpm --filter @auction/auth test          # 66 files, 697 passed
pnpm --filter @auction/auth-app test      # 137 passed, 27 skipped (no DB)
pnpm --filter @auction/identity-contracts test   # 34 files, 332 passed
pnpm --filter @auction/identity-rp test   # 10 files, 68 passed
pnpm --filter @auction/identity-db test   # 6 passed, 1 skipped (no DB)
pnpm --filter @auction/account test       # 125 files, 1107 passed
pnpm --filter @auction/ws test            # 4 files, 19 passed
# Local Postgres 16 + Redis for the integration tests
service postgresql start; redis-server --daemonize yes
pnpm --filter '@auction/db...' build && pnpm --filter @auction/db db:migrate
DATABASE_URL=postgresql://…/auction_test REDIS_URL=redis://127.0.0.1:6379 pnpm --filter @auction/auth-app test     # 164 files, 1875 passed
DATABASE_URL=… pnpm --filter @auction/identity-db test   # 7 files, 33 passed
DATABASE_URL=… pnpm --filter @auction/auth test          # 66 files, 697 passed
pnpm turbo run build --filter='@auction/web^...' --filter='@auction/api^...'
(cd apps/web && npx vitest run src/lib/bff src/app/api/bff src/middleware src/lib/legal-entity src/lib/auth)   # 80 files, 559 passed
(cd apps/api && npx vitest run src/infrastructure/jwt-authenticator src/infrastructure/bid-context-enriched-authenticator \
   src/middleware/require-auth src/middleware/bid-scope-policy src/middleware/csrf src/middleware/acting)       # 5 files, 31 passed
# Scratch repros (not committed):
#  - backup code + envelope, memory adapter and Postgres/buildDrizzleDatabase   -> 200 without envelope, 409 with it
#  - 2FA gate: resumed authorize and prompt=none+silver                         -> code issued without the gate
#  - isSafeNextPath with tab/LF/CRLF                                            -> safe=true, resolves off-site
#  - account revalidate vs delete race                                          -> session written back after sign-out
```
