# Round-3 audit: sign-in, LAX Account and Bid web sign-in

- **Target:** `origin/main` at `f1d19c81`, audited 2026-11-25. Both queued PRs had already been merged when this round started, so the target is main itself and nothing was merged locally:
  - #1728 `fix/r2-issuer-token-rate-limits` was squash-merged as `096f3fe2`.
  - #1731 `fix/r2-auth-p2-bundle` was squash-merged as `f1d19c81`.
  - On the files each PR touched, its head matches main. The one exception is 6 lines of `packages/auth/src/contracts.ts` that later came in from #1721.
- **Baseline:** round 2 audited `5f544eb2` (`review-notes-audit-r2-auth-account:audit.md`).
- **Scope:** only `git diff 5f544eb2..f1d19c81` (12 commits), limited to auth, LAX Account and Bid web sign-in, plus the flows those changes touch. The in-scope commits are:
  - #1728: issuer server-to-server limits, and per-visitor sign-in limits in Bid web and Account.
  - #1731: `LAX_ACCOUNT_ORIGIN` default, and step-up to turn off an organisation's two-step policy.
  - #1729: deletion banner.
  - #1721: optional-auth scope, the issuer `/token` endpoint closed, websocket expiry.
  - #1723: an e2e case.
  - #1719: the LAX Admin staff two-step reset.

  The Bid-journey and payments commits (#1718, #1720, #1724, #1726, #1727) are outside this scope. Below I only note how they affect round-2 rows.
- **Method:**
  - I read the diff and the code paths it touches.
  - I ran the fix PRs' unit and integration tests against local Postgres 16 and Redis 7.
  - I checked each round-2 finding once by hand on a local seeded stack, using Playwright and curl. The stack was set up the way `account-e2e-pr.yml` and `e2e-pr.yml` set it up:
    - `db:migrate`, `db:seed:local`, `db:seed:check-accounts`, `db:roles` and `db:configure-oidc-clients`;
    - auth, api, shop-api, Account and Bid web.

    Auth, web and Account trusted loopback as their proxy. That way, browser requests carried separate visitor addresses through `X-Forwarded-For`.
  - Flows that have an E2E spec were not run by hand: auth-routing, account-switching, the two-factor specs and the Account Playwright suite. I rely on CI for those, and I did not read CI results in this run.
- **Severity scale (same as round 2):**
  - **P0:** blocks the launch, or bypasses a security control.
  - **P1:** a real bug in a core flow.
  - **P2:** hardening, or a minor issue.

## Summary

**The round-2 launch blocker is fixed.**

- **N-P0-1:** the issuer's token endpoint no longer shares one 30-a-minute budget per web server.
  - Calls that authenticate as a confidential client are now counted per client and grant.
  - Live: 25 Bid sign-ins from 25 visitor addresses in 22 seconds all succeeded. Round 2 saw the 16th refused.
  - No per-address issuer bucket was created for the web server.
- **N-P1-1:** the deletion banner and "Keep my account" are back. Live: the banner showed after a deletion request, and "Keep my account" cleared it.
- **N-P1-2:** Account's issuer calls no longer share a 600-a-minute ceiling per address.
- **N-P1-3** (Bid journey): fixed by #1726. Its integration test passes.
- **N-P2-2** is partly fixed and **N-P2-3** is fixed. The other round-2 P2s are unchanged.

**No new P0.** The fixes add new limits, and those limits bring the issues below:

- **R3-P1-1:** the new per-visitor "sign-in start" limit in Bid web answers with an empty 429. It also counts the silent sign-in probe.
  - With `SILENT_SSO_ENABLED=true`, a signed-out browser behind an address that is over budget cannot open any Bid page. It gets the browser's own error page.
  - The address stays blocked while traffic continues, because refused attempts are counted too.
  - Shared addresses reach the budget first: mobile carrier NAT, offices and venue Wi-Fi.
- **R3-P2-1:** the issuer's new "failed client authentication" bucket is keyed on the caller's address and checked before the secret.
  - So one confidential client sending a wrong secret blocks every other client that reaches the issuer from the same address. This would happen during a secret rotation.
  - Live: 30 wrong-secret calls as the Account client made the next Bid sign-in fail.
- **R3-P2-2 to R3-P2-4:** smaller hardening items, listed below.

| Severity | Round-2 items still open | New this round |
|---|---|---|
| P0 | 0 | 0 |
| P1 | 0 | 1 |
| P2 | 8 (N-P2-2 partly) | 4 |

## Round-2 status

"Live" means I ran the flow on the local stack in this round.

| ID | Finding (round 2) | Status on `f1d19c81` | Code | Test | Live check |
|---|---|---|---|---|---|
| N-P0-1 | The issuer token endpoint has one 30-a-minute budget per web server | **Fixed** (#1728) | `apps/auth/src/middleware/auth-rate-limit.ts:428-474`: authenticated server calls (`/oauth2/token`, `introspect`, `revoke`, `/lax/account-*`, `/lax/data-exports*`; `server-client-caller.ts`) are counted per client and grant, at 120 a minute. Each client also has a ceiling of 6,000 a minute that counts successes only (`packages/auth/src/contracts.ts`). Calls with no credentials or a wrong secret keep the per-address budgets. Bid web and Account now count sign-in starts and failed code exchanges per visitor (`packages/identity-rp/src/visitor-sign-in-limit.ts`). | `server-client-rate-limit.test.ts` and `server-client-rate-limit.redis.integration.test.ts`, with `auth-rate-limit.test.ts`: 8 files, 121 tests pass. `visitor-sign-in-limit.test.ts`, the web and Account guard tests and the Redis integration tests also pass. | **Pass.** 25 Bid sign-ins, each from a fresh browser with its own visitor address, all reached `/auth/post-login` with `/api/auth/me` 200 (25 of 25 in 22 s). Redis held `rl:auth-issuer:server-client:lax-bid-web` = 50 (2 per sign-in) and one `server-grant` key per grant. No `rl:auth-issuer:127.0.0.1` key was created. |
| N-P1-1 | The deletion banner and "Keep my account" never appear | **Fixed** (#1729) | `account-security-facts.routes.ts:37` now parses the reader's result with the shared contract. `deletionRequestedAt` is required in `packages/identity-contracts/src/account-security-facts.ts`, and the reader returns ISO strings. | Route, service, contract and Account reader tests pass. `drizzle-account-security-facts.reader.integration.test.ts` passes against Postgres. | **Pass.** `check-new-person@` requested deletion. `/account` and `/account/profile` then showed "Your account will be deleted on 25 December" and a "Keep my account" button. Pressing it removed the banner and queued `account-deletion-cancelled`. |
| N-P1-2 | Account's issuer calls share one 600-a-minute ceiling | **Fixed** (#1728) | The same path as N-P0-1. Authenticated Account calls are keyed per client and access token, and the per-subject budgets in `account-caller.ts` stay. | `server-client-rate-limit.test.ts`: "does not let every person's page views share one ceiling". | **Pass.** After an Account sign-in and 4 pages, there was no `rl:auth-issuer:account-routes:<ip>` key. Only `server-client:lax-account-web` = 23 and the per-subject keys existed. |
| N-P1-3 | Bid journey: the next bidder is invoiced at the suspended leader's price | **Fixed** (#1726). Outside the auth scope; test only. | `clerk-lot-outcome.service.ts` moves the price and the winning flag to the chosen bid. | `lot-close-suspended-leader.integration.test.ts` and `sale-ending.integration.test.ts`: 8 tests pass. | Not run (Bid journey). |
| N-P2-1 | A two-step policy change does not reach existing sessions | **Open** | No change to `token-exchange.service.ts` or `refresh-replay-gate.ts`. | | Code reading. |
| N-P2-2 | Turning off an organisation's two-step policy needs no recent sign-in and tells nobody | **Partly fixed** (#1731). The recent sign-in is now required. **Nobody is told yet.** | `apps/api/src/routes/legal-entity-members.ts:235-238`: turning it off goes through `createRequireRecentPasswordAuth(PASSWORD_REQUIRED_POLICY)`. The web panel handles `recent_auth_required` and `credential_required`. There is no notice to members in the diff. | `legal-entity-members.routes.test.ts`, `two-factor-policy.actions.test.ts` and `two-step-policy-panel.test.tsx` pass. | **Pass for the step-up.** As `estate-owner@`, through the BFF: turning it on gave 200. Turning it off with the session's password sign-in aged to 3 hours gave **403 `recent_auth_required`**. With a fresh sign-in it gave 200. |
| N-P2-3 | Email change needs `LAX_ACCOUNT_ORIGIN`, but the doc says it defaults | **Fixed** (#1731) | `apps/auth/src/lax-account-origin.ts`: `accountEmailChangePage()` defaults to `https://account.lax.bid`. It is used for both the person and staff email-change pages. | `lax-account-origin.test.ts` passes. | **Pass.** Auth ran without `LAX_ACCOUNT_ORIGIN`. "Send confirmation links" for `check-client@` queued both `change-email` emails, with links on the default origin. Round 2 got 503 `channel_unavailable` here. |
| N-P2-4 | A new person sees "We couldn't load LAX Bid" until the worker runs | **Open** | `bid-context-enriched-authenticator.ts` is unchanged. | | Code reading. |
| N-P2-5 | Email-change links are 7-day tokens with no per-flow nonce | **Open** | Unchanged. | | |
| N-P2-6 | CI browser suites flush the rate-limit keys | **Open** | No change under `scripts/ci`. This matters more now: see R3-P1-1 and R3-P2-1, which CI cannot see either. | | |
| N-P2-7 | Bid journey: a saleroom sale with a draft lot cannot be ended | **Fixed** (#1726) | `sale-status-transition.service.ts` leaves draft lots alone. | `sale-ending.integration.test.ts` passes. | Not run. |
| N-P2-8 | Bid journey: KYC exposure counts maximums that are already outbid | **Open** | `drizzle-kyc.repository.ts` is unchanged. | | |
| N-P2-9 | Bid journey: a failed checkout revoke is never retried | **Open** | `checkout-orchestrator.ts` is unchanged. | | |
| N-P2-10 | Confirmation links sit unencrypted in `email_outbox.vars` | **Open** | Unchanged. This round's live email-change run showed the links still stored in `vars`. | | |
| N-P2-11 | Data export not checked end to end | **Open** (environment) | | | Not run. It needs object storage. |

**Round-1 items that round 2 listed as open PRs.** I did not re-audit these, because they are outside this round's scope:

- #1718, #1719, #1720 and #1721 are now merged.
- #1722 (LAX P1-4, P1-5, P1-6) and #1702 (the cutover doc) are not on main.
- On the sign-in path, #1721 closes the issuer's `/token` JWT endpoint (`DISABLED_AUTH_ENDPOINT_PATHS`, with `disableSettingJwtHeader`). Its test (`link-endpoints-closed.test.ts`) passes, and `GET` and `POST /api/auth/token` answered 404 live.
- #1721 also stops narrower tokens acting as the person on optional-auth routes (`optional-auth.ts`). Its test passes. I found no route that LAX Account calls with a narrow token that is behind `optionalAuth`.
- Round-1 P2-2 (fallback cookie name) and P2-3 (cross-site GET ends a session) are still open.

**Regression check.** The organisation two-step gate still applies at sign-in. After my turn-on call, `estate-owner@`'s next Bid sign-in was sent to `/two-factor/setup?…required_by=org` and got no relying-party session. That matches round-2 G-04.

## New findings

### P1

#### R3-P1-1: Bid's new per-visitor sign-in-start limit returns an empty 429 and also counts the silent sign-in probe. A shared address that goes over budget is locked out of every Bid page while silent SSO is on.

**Where**

- `apps/web/src/lib/bff/start-bid-authorization.server.ts:32-36`. Every call to `startBidAuthorization` counts against `VISITOR_SIGN_IN_LIMITS.startMax` (120 per 10 minutes per visitor address). Over budget, it returns `429` with an **empty body** and `retry-after: 60`.
- `startBidAuthorization` serves `/api/auth/login` and `/api/auth/sso-probe` (`apps/web/src/app/api/auth/sso-probe/route.ts`).
- With `SILENT_SSO_ENABLED=true`, `apply-silent-sign-in-edge.ts:42` redirects the first page view of any signed-out browser without silent-SSO cookies to the probe.
- The 429 sets no "probed" or quiet-period cookie. So **every** later page view by that browser is redirected to the probe again and refused again.
- `packages/identity-rp/src/visitor-sign-in-limit.ts:84-88` records the attempt before comparing, so refused attempts count too.
  - An address over budget stays blocked until its traffic drops below 12 a minute for long enough to clear the 10-minute window.
  - `retry-after: 60` is therefore wrong.
- LAX Account has the same limit at `apps/account/src/app/api/auth/login/route.ts:30-36`, with a plain-text body. Account sends every signed-out page view to that route.

**Failure in plain words**

- Many people can share one public address: mobile networks put many customers behind one address, and offices or the Wi-Fi at a live sale do the same.
- With silent SSO on, an address gets 120 starts in 10 minutes from that address's first visits alone. Link-preview and monitoring tools that keep no cookies add to the count, and so do repeated sign-in attempts.
- Once over budget, every signed-out visitor on that address who opens any Bid page sees the browser's "This page isn't working, HTTP ERROR 429" page instead of the page. This includes public sale and lot pages.
- It does not recover while the traffic continues.
- With silent SSO off, the same people get the empty 429 only when they press "Sign in".
- The silent-SSO runbook (`docs/runbooks/silent-sso-rollout.md`) plans to turn the flag on after Identity is live. If it is on at launch, this should be treated as a launch blocker.

**Proof** (local stack; Bid web restarted with `SILENT_SSO_ENABLED=true`)

1. 121 requests to `/api/auth/login` from one visitor address: requests 119 and 120 got 302, and request 121 got **429** with a 0-byte body. Another address still got 302. `zcard rl:bid-bff:signin-start:<addr>` then read 123, which shows the refused attempts were counted.
2. A fresh browser on the over-budget address opened `/sales`, `/lots` and `/`. Each got 302 to `/api/auth/sso-probe`, then 429, and Chromium showed `ERR_HTTP_RESPONSE_CODE_FAILURE`. The count rose to 127.
3. A fresh browser on a different address loaded `/sales` and `/` normally (200).

**Proposed fix**

- Leave the silent probe out of this budget. Or, when the probe is refused, fail open: set the quiet-period cookie and redirect to `nextPath`, the same as a probe that finds no session. A visitor's page view should never depend on a sign-in counter.
- Do not record attempts that have already been refused. Return a real `retry-after` from the window, and render a page for the 429 on `/login`, as the hosted pages do ("Too many attempts …").
- Make the start budget work for shared addresses. Count only starts that reach the issuer and are never completed. Or key on the address plus the pending-session cookie, and keep a much higher ceiling for the address alone.
- Add a test: probe refused, then the page still renders with 200 and the quiet cookie set.

### P2

#### R3-P2-1: A confidential client with a wrong secret blocks every client that shares its address from the token endpoint

- **Where:**
  - `apps/auth/src/middleware/auth-rate-limit.ts:431-438` and `:473`. Calls whose client authentication fails are counted in `rl:auth-issuer:server-auth-fail:${ip}`. The limit is 30 a minute on OAuth paths and 600 on Account paths.
  - That bucket is checked **before** the secret is looked up, for every server call from that address.
  - The test "refuses an over-budget address before looking up any secret" pins this behaviour.
- **Failure:** the calling address is the web server's address, and Bid web, Account, Shop and the API machine client may reach the issuer from one shared address (shared egress or an internal router). If one of them sends a wrong secret 30 times in a minute, every other client is refused for up to 60 seconds. That covers code exchange, refresh and token exchange for Bid and Account. A wrong secret is likely during a secret rotation, while old instances drain or after a bad deploy. People are sent back to `/login` or signed out.
  - Bid also counts each refused exchange against the visitor (`route.ts:203`).
- **Proof (live):**
  1. 30 `POST /api/auth/oauth2/token` calls as `lax-account-web` with a wrong secret got 401, and the 31st got 429. `server-auth-fail:127.0.0.1` read 30.
  2. A Bid sign-in straight after, with the correct `lax-bid-web` secret, ended on `/login?error=oidc_exchange` with `/api/auth/me` 401.
- **Proposed fix:**
  - Key the failure bucket on the presented `client_id` and the address, not the address alone.
  - When the address bucket is full, still let a call through if its secret checks out. Count only the failure.
  - Alert on `server-auth-fail` growth, because it means a misconfigured client.
  - Find out whether production servers share an egress address as the issuer sees it. If they do, raise this to P1.

#### R3-P2-2: The issuer does not count failed grants from an authenticated client at all

- **Where:** `auth-rate-limit.ts:467-470` removes rejected calls from the per-client ceiling. Each made-up code is also a new grant key. So the only limit on bogus code exchanges is the web server's per-visitor counter: `failedExchangeMax` 20 per 10 minutes per address.
- **Failure:** that counter is keyed on the full address. A visitor with an IPv6 /64, or many addresses, gets a fresh budget per address. Each attempt costs a pending-session start and an issuer token call, with code lookup and secret verification. This is a cost and noise problem. It no longer locks other people out, because failures do not use the shared budget.
- **Proposed fix:**
  - Add a high issuer-side ceiling on **rejected** grants per client, for example 600 a minute, with an alert.
  - Group IPv6 visitor addresses by /64 in `visitor-sign-in-limit.ts`, the same way the other limits should.

#### R3-P2-3: Issuer downtime counts as "failed sign-ins" against visitors

- **Where:**
  - `apps/web/src/app/api/auth/callback/lax-bid-web/route.ts:203` calls `recordFailedExchange` for every exception, including `IdentityUnavailableError` (timeouts, 5xx).
  - `apps/account/src/app/api/auth/callback/route.ts:107` does the same for everything except `PendingLoginEndedError`.
- **Failure:** during an issuer outage or a slow deploy, people retrying behind a shared address use up the 20 allowed failures. After the issuer recovers, they keep being refused for up to 10 minutes. The refusal reads as a sign-in error (`oidc_exchange` or `auth_failed`).
- **Proposed fix:** count only refusals of the grant (`invalid_grant`, 400 or 401 from the token endpoint), not "unavailable" errors. Add a test for each case.

#### R3-P2-4: Turning off an organisation's two-step policy still tells nobody (the rest of N-P2-2)

- **Where:** #1731 added the recent-sign-in check only. The `PUT /legal-entities/two-factor-policy` handler sends no organisation security notice, and nothing is recorded where members would see it.
- **Proposed fix:** when `required` goes from true to false, send owners and admins a security notice, naming who changed it and when. Add a test.

## Flows run and result

| Flow | Result |
|---|---|
| 25 Bid sign-ins from 25 visitor addresses within 22 s | **Pass** (N-P0-1 fixed) |
| Account sign-in, then `/account`, `/account/profile`, `/account/security`; issuer bucket keys | **Pass** (N-P1-2 fixed). No error states. |
| Account deletion request, banner, then Keep | **Pass** (N-P1-1 fixed) |
| Account email change with auth's `LAX_ACCOUNT_ORIGIN` unset | **Pass** (N-P2-3 fixed) |
| Organisation two-step policy on (fresh), off (sign-in 3 h old), off (fresh), through the Bid BFF | **Pass:** 200, then 403 `recent_auth_required`, then 200 |
| Organisation policy on, then `estate-owner@` signs in to Bid | **Pass.** Sent to two-step setup (G-04 still holds). |
| 121 sign-in starts from one address; Bid pages with silent SSO on | **Fail: R3-P1-1** |
| 30 wrong-secret token calls as one client, then a Bid sign-in | **Fail: R3-P2-1** |
| `GET` and `POST /api/auth/token` (#1721) | 404, as intended |

## Commands run

```bash
git config --global user.name mahmoudamrspace
git config --global user.email <owner address>
git fetch origin main review-notes-audit-r2-auth-account
git fetch origin refs/pull/1728/head refs/pull/1731/head     # both already squash-merged into main
git diff 5f544eb2..origin/main -- <scope paths>
pnpm install --frozen-lockfile
service postgresql start; redis-server --daemonize yes

# Env copied from .github/workflows/account-e2e-pr.yml and e2e-pr.yml (APP_ENV=development)
pnpm --filter @auction/db... build
pnpm --filter @auction/db db:migrate
pnpm --filter @auction/db db:seed:local
pnpm --filter @auction/db db:seed:check-accounts
DATABASE_URL_OWNER="$DATABASE_URL" pnpm --filter @auction/db db:roles
DATABASE_URL_AUTH="$DATABASE_URL" OIDC_CLIENT_IDS=lax-bid-web,lax-account-web pnpm --filter @auction/db db:configure-oidc-clients
pnpm turbo run build --filter=@auction/auth-app --filter=@auction/api --filter=@auction/account \
  --filter=@auction/web --filter=@auction/shop-api                       # 42 of 42 tasks
# auth: AUTH_TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128, SHOP_API_INTERNAL_BASE_URL set, LAX_ACCOUNT_ORIGIN unset
# web and Account: TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128; web later restarted with SILENT_SSO_ENABLED=true
PORT=3003 pnpm --filter @auction/auth-app start
PORT=3001 pnpm --filter @auction/api start
PORT=3011 pnpm --filter @auction/shop-api start
pnpm --filter @auction/account start
PORT=3000 node scripts/ci/start-e2e-web.mjs

# Fix-PR tests
(cd apps/auth && pnpm exec vitest run src/middleware/server-client-rate-limit.test.ts \
  src/middleware/server-client-rate-limit.redis.integration.test.ts src/middleware/auth-rate-limit.test.ts \
  src/routes/account-security-facts.routes.test.ts src/services/account-security-facts.service.test.ts \
  src/infrastructure/drizzle-account-security-facts.reader.integration.test.ts \
  src/lax-account-origin.test.ts src/container/link-endpoints-closed.test.ts)   # 8 files, 121 passed
(cd packages/identity-rp && pnpm exec vitest run src/visitor-sign-in-limit.test.ts)              # 3 passed
(cd packages/identity-contracts && pnpm exec vitest run src/account-security-facts.test.ts)      # 3 passed
(cd packages/auth && pnpm exec vitest run src/server.test.ts)                                    # 17 passed
(cd apps/account && pnpm exec vitest run src/server/infrastructure/visitor-limit-store.redis.integration.test.ts \
  src/app/api/auth/callback/route.test.ts src/app/api/auth/login/route.test.ts \
  src/server/infrastructure/issuer-security-facts-reader.test.ts src/server/domain/deletion-banner.vm.test.ts)  # 29 passed
(cd apps/web && pnpm exec vitest run src/lib/bff/visitor-sign-in-limit.redis.integration.test.ts \
  src/lib/bff/visitor-sign-in-limit.server.test.ts src/app/api/auth/callback/lax-bid-web/route.test.ts \
  src/app/api/auth/login/route.test.ts src/lib/security/two-factor-policy.actions.test.ts \
  src/components/organisation-team/two-step-policy-panel.test.tsx)               # 33 passed
(cd apps/api && pnpm exec vitest run src/routes/legal-entity-members.routes.test.ts src/middleware/optional-auth.test.ts)  # 62 passed
(cd apps/api && pnpm exec vitest run src/services/lot-close-suspended-leader.integration.test.ts \
  src/services/sale-ending.integration.test.ts)                                  # 8 passed

# Scratch Playwright and curl scripts (session scratchpad, not committed)
#  np01.mjs     25 Bid sign-ins, distinct visitor addresses; reads rl:auth-issuer:* keys  -> N-P0-1 fixed
#  acct.mjs     Account sign-in + pages + delete + Keep; reads issuer keys               -> N-P1-1, N-P1-2 fixed
#  email.mjs    Account email change with LAX_ACCOUNT_ORIGIN unset; reads email_outbox   -> N-P2-3 fixed
#  org2fa.mjs   organisation policy on/off through the BFF with a fresh and an aged sign-in -> N-P2-2 step-up
#  silent.mjs   + curl loop: 121 sign-in starts from one address, then page views        -> R3-P1-1
#  one.mjs      + curl loop: 30 wrong-secret token calls, then a Bid sign-in             -> R3-P2-1
```

Launch blockers open: 0
