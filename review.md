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
