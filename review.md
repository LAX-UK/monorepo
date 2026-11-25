# Review: PR #1728 `fix/r2-issuer-token-rate-limits`

Scope: findings **N-P0-1** (the token endpoint shares one 30-a-minute budget per web server) and **N-P1-2** (LAX Account's issuer calls share one 600-a-minute ceiling) from `origin/review-notes-audit-r2-auth-account:audit.md`.

Head reviewed: `30bf26c9`, against `origin/main` at `a38933a9`.

## What the PR does

- `apps/auth/src/middleware/server-client-caller.ts` (new) recognises server-to-server calls with `POST` and a path regex. The paths are `oauth2/token|introspect|revoke` and `lax/account-*`. The module reads the form body, proves the confidential client's secret, and derives a SHA-256 "grant key" from `refresh_token`, `code`, `subject_token` or `token`, in that order.
- In `auth-rate-limit.ts`, an authenticated server call is now budgeted in two places:
  - per client and grant: `serverClientGrantMax` 120 a minute;
  - per client: `serverClientMax` 6,000 a minute.
- It never touches the per-address bucket. Calls that fail client authentication, or carry none, still count per address.
- Before the secret is looked up, the per-address bucket is checked read-only. An over-budget address is refused without the lookup.
- `mount-oidc-routes.ts` wires `confidentialClients.authenticate`, which compares a hash of the secret in constant time.

## How I checked it

- Ran all of `apps/auth` (`vitest run --maxWorkers=2`): 141 files and 1,722 tests passed. The 28 skipped files are Postgres integration tests that this PR does not touch. `tsc --noEmit` and `biome check` are clean.
- Ran the new `server-client-rate-limit.redis.integration.test.ts` against a real `redis-server`. All 3 tests passed.
- Reverted the three source files to `origin/main`, kept the new tests and rebuilt `@auction/auth`:
  - **6 of the 11 new tests fail.** These are the N-P0-1 "many visitors through one server" and "one grant replayed" cases, both N-P1-2 cases, and both matching Redis cases.
  - The other 5 are guard tests (secret guessing is still limited per address; no lookup for missing credentials). They pass both ways, which is expected.
  - With the PR restored, all 11 pass.
- Wrote throw-away scratch tests against the PR's middleware (not committed) to check the two findings below. Both reproduced.

## Findings

### F1 (blocker): one abusive visitor can still lock every Bid sign-in and refresh, now behind a 6,000-a-minute shared budget instead of 30

**Where.** `auth-rate-limit.ts`, the `server-client:${clientId}` bucket. It counts every call whose *client* authenticates, whatever happens to the *grant*.

**Failure.**
- A code exchange with a made-up code is still an authenticated client call. The Bid server presents its own valid secret, so the call lands in the shared per-client bucket. Each made-up code also gets a fresh per-grant bucket, so that bucket never limits it.
- A signed-out visitor can make the Bid server send such calls (audit N-P0-1, proof step 5).
- Bid web has no per-visitor limit on `/api/auth/login` or `/api/auth/callback/lax-bid-web`. I grepped the routes, the BFF helpers and `middleware.ts`, and found nothing.
- So one client can fill `serverClientMax`. After that, every Bid code exchange, refresh and token exchange for every user gets 429 until the window slides. Account's callback has the same shape.
- The scratch test confirmed it. After `serverClientMax` authenticated calls carrying distinct invalid codes, a different user's refresh got 429.

**Why it matters.** The audit's own requirement holds that rate limits must still stop a single abusive client. The PR raises the cost of the attack but does not remove the shared choke point.

**Fix.**
1. Count only grant calls that succeed in the per-client ceiling. Track the member as the sign-in branch already does (`slidingIncrementTracked`), and `zrem` it when `c.res.status >= 400`.
2. Bound failed grants per visitor, at one of these two layers:
   - In Bid web and LAX Account: add a per-visitor-address sliding limit (Redis, same helper family) on the login start and on the OIDC callback, before `exchangeAuthorizationCode`.
   - Or at the issuer: have the BFF and Account forward the visitor address with the shared client-IP token, as the API path does since #1712. Then keep a per-visitor failure bucket for authenticated code exchanges that fail.
3. Add a test. Many failed code exchanges from one visitor through one client are followed by a different user's refresh, which must get 200. A second test checks that the per-visitor limit refuses the abuser.

### F2 (should fix with this PR): some of Account's server calls are still per-address, and filling that bucket blocks Account's token calls

**Where.**
- `SERVER_CALL_PATH` in `server-client-caller.ts`. `ACCOUNT_ROUTE_PATH` in `auth-rate-limit.ts` is the same regex.
- The pre-check `failureBucketRetryAfterSec(redis, addressBucket)`.

**Failure.**
- The regex allows one path segment after `account-*`, and only `lax/account-` prefixes. Account also calls these server to server:
  - `/lax/data-exports`, `/lax/data-exports/current`, `/lax/data-exports/download` and `/lax/data-exports/delete` (`apps/account/src/server/infrastructure/issuer-data-export-gateway.ts`);
  - `/lax/account-sign-in-methods/passkeys/rename` and `/lax/account-sign-in-methods/passkeys/remove`.
- These still fall into the general `rl:auth-issuer:${ip}` bucket of 30 a minute for the Account server's address.
- For `/oauth2/token`, the read-only pre-check uses the same general bucket. So about 30 of those calls a minute, across all Account users, make every authenticated Account token call return 429. The pre-check's assumption that only failing calls count does not hold for that bucket.
- The scratch test confirmed it. 30 authenticated data-export calls, then one authenticated refresh, gave 429.

**Fix.**
- Build the server-call path set from the exported path constants in `@auction/identity-contracts` (one list, shared by both files), not from a hand-written regex. Include `lax/data-exports*` and the two-segment passkey paths.
- Give the pre-check its own bucket, for example `rl:auth-issuer:server-auth-fail:${ip}`. Increment it only when client authentication fails on a server path, and check only that bucket before the lookup. Then unrelated per-address traffic can never block authenticated calls.
- Add tests for a data-exports call and a passkey rename (budgeted per client), and one for "general bucket full, authenticated token call still 200".

### F3 (minor): Account routes that carry a `code` field are keyed on the code, not the session

**Where.** `GRANT_FIELDS` order in `server-client-caller.ts`.

**Failure.** On `/lax/account-phone/verify` the body has both `code` (the person's SMS code) and `token` (their access token). The grant key becomes a digest of the submitted code, so every guess gets a fresh per-grant bucket. The per-subject limits behind the route (`phoneVerifySubjectMax`) still bound guessing, so I see no exploit today. But the per-grant layer does not mean what its comment says.

**Fix.** For `/lax/*` paths, key the grant only on `token`. Use the `refresh_token`/`code`/`subject_token` order only for `/oauth2/*`. Add a unit test that two different `code` values with the same `token` share one bucket.

### F4 (nits)

- SOLID and DRY: `ACCOUNT_ROUTE_PATH` and `SERVER_CALL_PATH` duplicate the Account-route pattern in two modules; F2's single list fixes this. Moving the caller identification into its own module (SRP) is good. The authenticator is injected (DIP), and with no authenticator the middleware keeps the old per-address behaviour.
- The Redis integration test calls `ctx.skip()` when `redis-server` is not on `PATH`. Make sure the CI image has it, or the 3 tests pass without running anything.
- The `contracts.ts` comment says authenticated Account calls are "budgeted per client and grant". Update it once F1 changes the per-client ceiling to count successes only.

## Security summary

- **Brute force of client secrets:** still bounded per address. A failed authentication falls through to the address bucket, and an over-budget address is refused before the DB lookup. Good.
- **Brute force of codes and tokens:** they are high-entropy, and the per-grant and per-subject limits still apply. Good, apart from F3.
- **Single abusive client:** **not stopped** (F1).
- **Availability for legitimate traffic:** better for Bid. Still degradable for Account (F2).

## Verdict

Verdict: FIX FIRST

Exact fixes required before merge:
1. F1: count only successful grant calls in `rl:auth-issuer:server-client:*`. Add a per-visitor limit on failed code exchanges, either web-side on login start and callback, or at the issuer through a forwarded visitor address. Add the "one visitor's bogus codes do not block another user's refresh" test.
2. F2: derive the server-call paths from the identity-contracts constants, including `lax/data-exports*` and the passkey sub-paths. Move the pre-check to a dedicated failed-client-authentication bucket. Add the matching tests.
3. F3: key `/lax/*` calls on `token` only, with a test.

## Fixes after review

Fixed on `fix/r2-issuer-token-rate-limits` (commit `53285c92`). Each fix has a test that fails without it: I put the PR's original `auth-rate-limit.ts` and `server-client-caller.ts` back, kept the new tests, and 13 of the 26 tests in the two rate-limit files failed (the F1, F2 and F3 cases, in both the in-process and the real-Redis files).

- **F1 (blocker).**
  - `rl:auth-issuer:server-client:*` now counts only calls that succeed. The member is tracked as the sign-in branch does, and removed when the response is 400 or above, or when the call is refused. Rejected grants therefore never use up the budget that everyone else shares. The per-grant budget and the per-client ceiling for successful calls are unchanged.
  - Rejected code exchanges are bounded per visitor in the web servers, before the issuer is called. `@auction/identity-rp` gains `visitor-sign-in-limit.ts`, with a Redis sliding-window store and budgets in `VISITOR_SIGN_IN_LIMITS`: 120 sign-in starts and 20 failed code exchanges per visitor address per 10 minutes. Bid web (`startBidAuthorization` and the `lax-bid-web` callback) and LAX Account (login and callback) use it with the visitor address resolved the way the BFF already does. A visitor over budget gets 429 on the login start, and the callback is not exchanged. A counter that cannot be reached never blocks a sign-in, because the issuer's budgets still apply. An address that cannot be resolved is not budgeted, so unknown visitors never share one bucket.
  - Tests: a unit test and a real-Redis test where more than `serverClientMax` made-up codes come from one client and another person's refresh still gets 200 (the per-client set is empty afterwards). A test where the per-client ceiling still stops a client whose calls succeed. Guard, store and route tests for the per-visitor limits, including a Redis integration test of the store (`visitor-limit-store.redis.integration.test.ts`).
- **F2.**
  - Server-call paths are built from the exported `@auction/identity-contracts` path constants (`/lax/account-*` and `/lax/data-exports*`, including the data-export and passkey sub-paths). The two hand-written regexes are gone, and the set is shared by both modules (`isAccountServerPath`).
  - The pre-check now reads its own bucket, `rl:auth-issuer:server-auth-fail:${ip}`. It is incremented only when a presented client secret is refused. General per-address traffic can no longer block authenticated calls.
  - Tests: each data-export and passkey path is budgeted per client; every account path constant the contracts export is recognised; a full general bucket leaves an authenticated token call at 200 (unit and real Redis).
- **F3.** `/lax/*` calls are keyed on `token` only. `/oauth2/*` keeps the `refresh_token`, `code`, `subject_token`, `token` order. Tests: different `code` values with the same `token` share one bucket (unit and real Redis), and the token endpoint still keys on the code.
- **F4.** The `contracts.ts` comment now describes the success-only per-client ceiling and points to the per-visitor limits. The Redis integration tests ran against a real `redis-server` and did not skip. `redis-server` must be on the CI image's `PATH`, and it was here.

### Checks run (Node 22, real Postgres 16 with all migrations and roles applied, real Redis, `--maxWorkers=2`)

- `tsc --noEmit` clean for `apps/auth`, `apps/account` and `apps/web`; `biome check .` clean.
- Every static-checks guard from `.github/workflows/ci.yml` passes. This includes the identity boundary and extractability checks, layers, circular deps and the vitest mock hygiene guard. `ci:auth-terraform-env` cannot run in this checkout because there is no Terraform directory, and it is not part of that job.
- Suites: `apps/auth` 169 files and 1,927 tests passed, none skipped; `packages/auth` 719; `packages/identity-rp` 84; `apps/account` 1,118; the `apps/web` BFF, auth-route and http suites 152. No worker store changed, so the worker role-contract suites were not needed.

## CI fix

- `visitor-limit-store.redis.integration.test.ts` spawned its own `redis-server`, which the CI `test` job does not have, so it failed with "redis-server did not start". It now connects to the Redis CI provides through `REDIS_URL`, as the other Redis integration tests do, and is skipped when `REDIS_URL` is unset. It is still a real-Redis test; counters use a per-run tenant id so reruns never collide.
- Run locally against a real Redis (`REDIS_URL=redis://127.0.0.1:6379`): the test passes (2 tests), and the full `apps/account` suite passes (126 files, 1,118 tests, `--maxWorkers=2`).

## CI fix 2

Failure: browser-gates, `/login -> /api/auth/login did not redirect to authorize (500)`.

Cause found: the Bid per-visitor sign-in guard (new in this PR) called the shared BFF Redis client
without connecting it. That client is created with `lazyConnect` and no offline queue, so the
first limiter commands were refused. The guard failed open, so sign-ins were never counted, and
the refused pipeline commands surfaced as unhandled rejections in the login route. Reproduced
locally against a real Redis.

Fix: the guard now connects the client before counting. The limit itself is unchanged.
Test: `visitor-sign-in-limit.redis.integration.test.ts` fails without the fix (nothing counted)
and passes with it.

Status: the full local web build and browser gate run was still in progress when this note was
written; the 500 is not yet confirmed as fully explained by this cause. Check the next CI run.

## Final recheck

Head checked: `0a2d90a3`, on base `a38933a9`. Scope: only F1 to F4, "Fixes after review", "CI fix" and "CI fix 2". Node 22, local Postgres 16 and Redis 7, `--maxWorkers=2`.

### The fixes and their tests

- **F1 (issuer side).** `rl:auth-issuer:server-client:*` now counts a call with `slidingIncrementTracked`. The member is removed when the call is refused or answered with 400 or above, so a rejected grant never stays in the shared set. The per-grant budget comes first, and the ceiling still applies to calls that succeed. Correct.
- **F1 (web side).** `@auction/identity-rp` `visitor-sign-in-limit.ts` is used in Bid web (`startBidAuthorization` and the `lax-bid-web` callback) and in LAX Account (login and callback). Each checks the visitor's failed exchanges before calling the issuer and records a failure only when the exchange throws. Account does not count a sign-in that was ended on purpose (`PendingLoginEndedError`). The guard fails open, and an address that cannot be resolved is not budgeted. Correct.
- **F2.** The server paths come from the `@auction/identity-contracts` `*_PATH` exports (`/lax/account-*` and `/lax/data-exports*`). The pre-check reads only `rl:auth-issuer:server-auth-fail:${ip}`, which is incremented only when a presented secret is refused. Correct.
- **F3.** `/lax/*` keys on `token` only. `/oauth2/*` keeps the old field order. Correct.
- **F4.** The `contracts.ts` comment is updated. The Redis integration tests ran here against real Redis and did not skip.
- **CI fix.** The Account store test now uses `REDIS_URL` and runs against real Redis. It passes (2 tests).
- **CI fix 2.** `bidVisitorSignIn` now calls `ensureBffRedisConnected()` before counting. That helper already existed and connects the lazy shared client when its status is `wait`. If the connect fails or overlaps another connect, the guard catches the error and fails open, so it cannot turn into a 500.

### Revert checks (real Redis, `--maxWorkers=2`)

| Source reverted (tests kept) | Result without the fix | With the fix |
|---|---|---|
| `auth-rate-limit.ts` and `server-client-caller.ts` back to `30bf26c9` | 13 of 26 fail: F1, all F2 paths, the full-general-bucket case, F3, unit and real Redis | 26 of 26 pass |
| Bid web login and `lax-bid-web` callback routes back to `30bf26c9` | 3 of 19 fail (start limit, no exchange when over budget, failure recorded) | 19 of 19 pass |
| Account login and callback routes back to `30bf26c9` | 3 of 23 fail (same three cases, plus the ended-sign-in exclusion) | 23 of 23 pass |
| `visitor-sign-in-limit.server.ts` back to `53285c92` (CI fix 2) | the real-Redis test fails: nothing was counted (`expected 0 to be 1`) | 4 of 4 pass |
| (none) `packages/identity-rp` `visitor-sign-in-limit.test.ts` | n/a | 3 of 3 pass |

### End to end (local stack: auth, api, Bid web and Account from production builds, seeded Postgres, real Redis, no rate-limit flushing between steps)

- Sign-in through Bid web: `/login` 307, then `/api/auth/login` 302, authorize, `sign-in/email` 200, the `lax-bid-web` callback 302 and `/home`. It worked three times from three visitor addresses. There was no 500 on `/login` and no unhandled rejection in the web or Account logs. A few `SessionLookupTransientError` lines appear only from before the issuer finished starting, and running more sign-ins added none.
- Sign-in through LAX Account: `/api/auth/login` 307, authorize, `sign-in/email` 200, `/api/auth/callback` 307 and `/account`. It worked twice.
- The counters are really written: `rl:bid-bff:signin-start:*`, `rl:lax-account:signin-start:*` and the issuer's `server-client` and `server-grant` sets all exist in Redis.
- One abusive client is still limited:
  - One visitor address started 125 sign-ins and got 120 × 302, then 5 × 429.
  - A second visitor address sent 25 callbacks with made-up codes, each with a valid state. The issuer was called for the first 20 only: the failure counter stopped at 20, and no new per-grant buckets appeared after that.
  - None of the 25 failures entered the shared `server-client:lax-bid-web` set, which held only the successful sign-ins.
  - Afterwards, a different person signed in through both Bid web and Account without trouble.

### CI

The required checks on head `0a2d90a3` are all green. `ci-result` is success. `browser-gates` is success, which covers the `/login → /api/auth/login` step that failed before CI fix 2. `account-browser-gates`, `test`, `static-checks`, all 8 `web vitest` shards and the build pass. `art-browser-gates` is skipped by path filter. "CI fix 2" said the 500 was not yet confirmed as fully explained. Both the green `browser-gates` run and the local end-to-end run now confirm it.

### Remaining (not blocking)

- `docs/pr-notes/pr-1728-notes.md` and the PR body still describe only the first commit (for example "No change is needed in Bid web or Account"). Update the PR body before merging so it describes the per-visitor limits.

Verdict: SHIP
