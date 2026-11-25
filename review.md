# Review of #1736: `fix/r3-auth-limits` (round-3 sign-in limit findings)

- **Reviewed head:** `83f66ad0` (5 commits on `origin/main` at `3bfb8bef`). Reviewed 2026-11-25.
- **Measured against:** `origin/review-notes-audit-r3-auth-account:audit.md`, findings R3-P1-1 and the P2s (R3-P2-1 to R3-P2-4).
- **Method:**
  - Read the whole diff and the paths it touches: the Bid BFF start, probe and callback; the Account login and callback; the issuer middleware; and the shared limiter in `identity-rp`.
  - Ran the tests with real Redis 7 (and Postgres 16 where a suite needs it), using `--maxWorkers=2` and `CI=true`, so the Redis integration tests cannot skip.
  - Reverted each fix and re-ran its tests.
  - Ran one scratch unit test, deleted afterwards.
  - Nothing was pushed to the PR branch. This branch adds only this file.
- **Public repo:** limit gaps are described without reproduction steps.

## Result per audit item

| Item | Status on the PR | Evidence |
|---|---|---|
| **R3-P1-1:** empty 429, probe counted, shared address locked out of every page | **Fixed** | **Refusals.** `admit` records a start only while the window has room. A refused start is removed and not counted, and `retry-after` comes from the oldest kept event (`visitor-sign-in-limit.ts:77-93`).<br>**Silent probes.** They use their own key (`signin-probe`). Over budget, a probe ends through `redirectSilentGuest`, which sets the quiet cookie and the guest result, so the page opens and the next page views do not probe again (`start-bid-authorization.server.ts:38-58`).<br>**Pressing "Sign in" over budget.** It now goes to `/login?error=rate_limited`. That renders the existing `HostedLoginErrorPanel` and does not redirect back to start, so there is no loop. On Account it goes to `/?error=rate_limited`, which renders the existing `SignInSplit` notice. |
| R3-P2-1: one client's wrong secret blocks the others on the address | **Fixed** | The failure bucket is keyed on the address plus a 16-hex SHA-256 digest of the presented `client_id`, so no attacker-chosen text goes into a key. An address-wide bucket 10 times wider still limits made-up client ids. Both buckets are checked before the secret lookup (`auth-rate-limit.ts:435-498`). |
| R3-P2-2: failed grants are not counted at the issuer | **Partly fixed (as stated in the PR)** | IPv6 is grouped per /64, and IPv4-mapped addresses count as their IPv4 address (`visitorBudgetAddress`). There is still no issuer-side ceiling on rejected grants. The PR leaves that for a decision, which is acceptable. |
| **R3-P2-3:** issuer downtime counts as failed sign-ins | **Partly fixed (see F1)** | Timeouts, 5xx, 408 and 429 no longer count. But every other 4xx from the token endpoint still counts against the visitor, and that includes the server's own `invalid_client`. |
| R3-P2-4: no notice when the organisation two-step policy is turned off | Not in this PR (the PR says so) | Still open. It needs a product decision. |

## Do the limits still stop abuse?

Yes.
- A visitor who keeps trying gets at most `startMax` (120) interactive starts per 10 minutes per /64, plus the same number of silent probes.
  - This is the same ceiling as before.
  - The total per address can be up to twice as high, because probes have their own budget. That is acceptable: a probe uses `prompt=none` and costs the issuer one authorize call.
- Refused attempts are not kept, so an address over budget recovers as the window moves on. The cap is still enforced at every point in the window.
- The Redis `admit` is not atomic: it adds, counts, then removes the event if over budget. Near the limit, concurrent starts can refuse a few extra requests. They can never admit more than the limit, so the error is on the safe side.
- On the issuer, wrong-secret guessing stays at 30 a minute per address per client id, and 300 a minute per address across ids. A wrong secret from one server no longer refuses a different server.

## Findings

### F1 (P2, should fix before merge): a server-side client-authentication failure still counts against visitors

- `recordFailedCodeExchange` counts any `IdentityRejectedError`.
- `throwTokenEndpointFailure` (`identity-rp/src/errors.ts:19-28`) raises that error for every 4xx except 408 and 429.
- So when the web server's own client secret is wrong, every visitor's exchange is charged to that visitor. That happens in the rotation or bad-deploy case that R3-P2-1 describes, where the issuer answers 401 `invalid_client`.
- A scratch unit test confirmed that an `IdentityRejectedError(401, …, "invalid_client")` is recorded.
- **Effect:** visitors behind a shared address use up `failedExchangeMax` (20 per 10 minutes) during the incident. They then keep getting `oidc_exchange` / `auth_failed` for up to 10 minutes after the secret is fixed. This is the failure R3-P2-3 set out to remove; only the cause is different.
- **Fix:** count only when the visitor's code or session was refused, that is, when `oauthError` is `invalid_grant`, or `login_required` (the auth-time and recent-authentication rejections from `auth-time.ts`). Treat `invalid_client`, `unauthorized_client` and any 4xx without an `oauthError` as server faults and do not count them. Add a test for each.

### F2 (P2, optional): a refused Account sign-in drops where the person was going

- `apps/account/src/app/api/auth/login/route.ts` redirects to `/?error=rate_limited` with no return path or reason.
- When the person presses "Try signing in again", they start from the default page, not the one they asked for.
- Bid keeps `next`.

### F3 (P3, note): `retry-after` on a 302

- Interactive refusals now send a redirect that carries `retry-after`.
- Browsers ignore it there, and the page says "a few minutes". That is harmless.
- It would only help if non-browser clients use it.

### Design and structure

- **Shared code.** The limiter's policy now lives in one place (`identity-rp`): admission, the separate probe budget, address grouping, and which failures count. Bid and Account differ only in their key prefix and their address resolver. The extracted `redirectSilentGuest` is shared by the callback and the start route.
- **Issuer split.** Splitting `identifyServerCaller` into `presentServerCall` and `authenticateServerCall` is a fair separation: reading the credentials comes before any limit, and checking the secret comes after.
- **Pages.** The visible pages reuse the established designs: `HostedLoginErrorPanel` on Bid and the `SignInSplit` landing notice on Account. The copy is plain and the notice uses `role="status"`. No new components were added.
- **Store interface.** `VisitorLimitStore` gained `admit`. Both implementations, Redis and Account's in-memory test store, implement it.

## Tests run

All runs used real Redis 7, `--maxWorkers=2` and `CI=true`.

| Run | Result |
|---|---|
| `packages/identity-rp` | 11 files, 95 tests pass |
| `packages/auth` | 66 files, 719 tests pass |
| `apps/auth` | 171 files, 1,938 tests pass. The issuer Redis integration test ran 7 tests, none skipped. |
| `apps/account` | 127 files, 1,122 tests pass. The Redis store test ran 4 tests. |
| `apps/web` (`src/lib/bff`, `src/lib/auth`, `src/app/api/auth`, `src/components/auth`) | 69 files, 402 tests pass. The Redis limiter test ran. |
| `tsc --noEmit` for web, account, auth, identity-rp and the auth package; `biome check .` | clean (3 warnings that are already on main) |

**Revert checks.** Each fix was reverted to the merge base and its tests re-run:

| Reverted fix | Tests that failed |
|---|---|
| Limiter (`identity-rp`) | the start, probe-budget, outage, unknown-address, IPv6 /64 and IPv4-mapped tests |
| Bid start route | the over-budget probe fallback and the "sign-in page says to wait" route tests (some failures are the old interface) |
| Issuer | the R3-P2-1 unit test and the Redis integration test (429 instead of 200) |
| Account login route | the route tests (by interface) |
| Bid guard | the guard tests |

The behavioural tests fail for the right reason. Some route tests fail only because the old interface (`allowStart`) is gone. That is acceptable, because the behavioural tests cover the same paths.

**Scratch test (deleted).** An `invalid_client` 401 is recorded against the visitor (F1).

## Exact fixes required

1. **Count only the visitor's own failures.**
   - In `packages/identity-rp/src/visitor-sign-in-limit.ts`, change `recordFailedCodeExchange` so it counts only when `cause` is an `IdentityRejectedError` with `oauthError === "invalid_grant"`, or `oauthError === "login_required"` (the rejections from `assertRecentAuthentication` in `auth-time.ts`).
   - Do not count `invalid_client`, `unauthorized_client`, or a 4xx with no `oauthError`.
   - Add tests: `invalid_grant` and `login_required` are counted, `invalid_client` is not, and outages are not (the outage test already exists).

Optional: keep the return path on Account's refusal (F2).

Verdict: FIX FIRST

## Fixes after review

- **F1 (fixed).** `recordFailedCodeExchange` now counts only a refusal of the visitor's own code or session: `invalid_grant` or `login_required`. `invalid_client`, `unauthorized_client` and a 4xx without an OAuth error are server faults and are not counted.
- **Tests.** New unit tests: `login_required` is counted; `invalid_client`, `unauthorized_client` and a bare 403 are not counted (the latter fails on revert). The outage test already existed. The Account Redis integration test now uses an `invalid_grant` refusal with its OAuth code.
- **Checks.** After merging `origin/main` (clean): tsc clean for identity-rp, auth package, account and auth app; the web app's only tsc error is a missing built `@auction/api/app` in this environment. Biome clean (3 existing warnings). All CI lint guards pass. Suites with real Redis, `--maxWorkers=2`, `CI=true`: identity-rp 97, packages/auth 719, account infrastructure (incl. Redis store) 121, web bff/auth routes 402 (Redis limiter ran). Account and issuer full suites pass except tests that need services not available here (skipped).
- F2 (optional return path) and F3 left as is.

## Final recheck

- **Rechecked head:** `e7cce7c3` (the F1 fix on top of a clean merge of `origin/main`). Rechecked 2026-11-25.
- **Scope:** only the item under "Exact fixes required" and the "Fixes after review" section, plus the three end-to-end checks asked for. The rest of the PR was not reviewed again.
- **Environment:** real Postgres 16 and Redis 7, `--maxWorkers=2`, `CI=true`.

### Fix 1: count only the visitor's own failures

- **Correct.** `recordFailedCodeExchange` now counts only an `IdentityRejectedError` whose `oauthError` is `invalid_grant` or `login_required` (`visitor-sign-in-limit.ts`, `isVisitorOwnRejection`).
  - `invalid_client`, `unauthorized_client`, a 4xx without an OAuth error, and outages are not counted.
  - The token endpoint adapter passes the OAuth error code from the response body into the error, so a real `invalid_grant` is still counted.
  - The two places that produce `login_required` (`auth-time.ts`) both raise `IdentityRejectedError`, so they are counted as the review asked.
- **Tests.** The new test "does not charge visitors for the server's own client-authentication failures" (`invalid_client`, `unauthorized_client`, bare 403) **fails when the fix is reverted** and passes with it. The `login_required` test passes either way. That is expected, because it guards against over-narrowing rather than testing the fix. The outage test still passes.
- **Account Redis integration test** (now using an `invalid_grant` refusal) ran against real Redis: 4 tests, none skipped.

### No regressions in the touched suites

| Run | Result |
|---|---|
| `packages/identity-rp` | 11 files, 97 tests pass |
| `packages/auth` | 66 files, 719 tests pass |
| `apps/auth` (issuer) | 171 files, 1,938 tests pass |
| `apps/account` | 127 files, 1,122 tests pass; the Redis store test ran (4 tests) |
| `apps/web` (`src/lib/bff`, `src/lib/auth`, `src/app/api/auth`, `src/components/auth`) | 69 files, 402 tests pass; the Redis limiter test ran |

### End to end, locally (built apps: issuer, API and Bid web; seeded database; real Redis)

- **Sign-in through Bid web works.**
  - `scripts/ci/verify-bid-web-bff-roundtrip.mjs` passes.
  - A browser sign-in goes from `/login?next=/results` to the issuer, then back through the callback to `/auth/post-login?next=/results`.
  - After that, `/api/auth/me` returns `authenticated: true`.
- **An over-limit visitor sees a proper page.**
  - With the interactive budget for the address full, pressing "Sign in" gives a 302 (with `retry-after`) to `/login?error=rate_limited&next=/results`.
  - That URL renders with status 200 as the standard sign-in error panel: "Too many sign-in attempts. Please wait a few minutes, then try again.", with "Try again" and "Back to sign-in".
  - It is not a blank 429. The refused start was not added to the count.
- **Silent SSO does not lock pages** (`SILENT_SSO_ENABLED=true`, normal browser user agent).
  - **Under budget:** the first page view probes once (`prompt=none`). It ends as a guest with the quiet cookie, and the page opens. Later page views do not probe again. One probe is counted, and nothing is counted on the interactive budget.
  - **Probe budget full:** the probe is refused before it reaches the issuer. The visitor is sent straight back to the page they asked for, which opens with status 200 and the quiet cookie. Later page views open without probing. The refused probe was not counted, and the interactive budget stayed at 0.

### CI

All checks on `e7cce7c3` pass, including `ci-result`, `browser-gates` and `account-browser-gates` (`art-browser-gates` was skipped by its path filter). The branch is one commit behind `origin/main` (an E2E-only commit). It merges cleanly.

### Not required, still open

- F2 (keep the return path on Account's refusal) and F3 (`retry-after` on a 302) are optional and unchanged.
- R3-P2-2's issuer-side ceiling and R3-P2-4 stay open for a decision, as the PR says.

Verdict: SHIP
