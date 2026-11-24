# Review: PR #1710 — backup codes with the at-rest envelope; legacy phone endpoints

Reviewed head `836f17ce` (branch `fix/auth-envelope-cas-phone-endpoints`) against base `main` at `8b428be1`.
Scope: audit findings P0-1 and P1-3 from `review-notes-audit-auth-account:audit.md`.

## Summary

- **P1-3 (phone endpoints).** Fixed correctly. `/phone-number/send-otp` and `/phone-number/verify` now return 404 for every path variant I tried. Nothing in `apps/account`, `apps/web` or any other app calls them.
- **P0-1 (backup codes).** The fix is in the right layer, the at-rest wrapper (`packages/auth/src/adapter-at-rest.ts`).
  - It covers every Better Auth adapter method that takes a where clause, for every randomly sealed column: all `account` token fields, `providerEmail`, and `twoFactor.secret` / `backupCodes`.
  - Encryption at rest is not weakened.
  - Using a code and then trying it again is refused.
  - The integration test uses the real `createAuth` and the real envelope against Postgres, and it fails without the fix.
- **Blocker: two simultaneous uses of one code both succeed.** I measured this against real Postgres.
  - It also happens without the envelope, so it is not a regression from this PR. The cause is how the Postgres path of Better Auth's drizzle `incrementOne` is built.
  - But the PR description says this case is safe, and the review bar asks for it.
  - The fix is small and goes in the same layer. I proved it locally (see F1).

## Findings

### F1. Two simultaneous uses of one backup code can both succeed (Medium; already on `main`, but the PR says it is safe)

- **Where:**
  - `packages/auth/src/adapter-at-rest.ts:343-357` sends the guarded swap to the inner `incrementOne`.
  - On Postgres, `@better-auth/drizzle-adapter` (`dist/index.mjs:544-546`) builds that as `UPDATE … WHERE id IN (SELECT id … WHERE <guard> LIMIT 1)`.
- **Why it fails:**
  - The guard (`backupCodes = <ciphertext read>`) sits only inside the subquery.
  - Under READ COMMITTED, a second transaction that waited on the row lock re-checks only the outer `id IN (…)` against the new row version. It does not re-check the guard.
  - So when two requests race, both swaps report success and both get a session.
- **Measured:**
  - A scratch integration test (not committed) ran two `verify-backup-code` requests at the same time with the same code, on two pending sign-ins for the same person.
  - With the envelope: both returned `200` in 3 of 8 runs.
  - Without the envelope: 2 of 8 runs.
- **Impact:**
  - It needs the password and a valid code, so it gives no new access.
  - But one code can produce more than one session, which breaks single use.
  - It also contradicts the PR's claim that "a code still can't be used twice".
- **Fix (in the wrapper, so it stays where sealed columns are handled):**
  - When `resolveSealedWhere` rewrote the where clause and `increment` is empty, do the swap with the inner adapter's `update(...)`, not `incrementOne(...)`.
  - Drizzle's `update` is `UPDATE … SET … WHERE <guard> RETURNING`, which Postgres re-checks after a lock wait.
  - Better Auth's backup-code swap always passes `increment: {}`, so it takes this path. Counter increments keep using `incrementOne`.
  - I prototyped this (about 5 lines) and re-ran 16 simultaneous runs: **0 of 16** produced two sessions, and the existing integration test still passed. I reverted it afterwards and did not push it.
  - Add an integration test that fires two uses of one code at the same time and asserts at most one `200`.
  - Separately, report the subquery-only guard upstream (or patch it in `patches/`), since it affects every guarded `incrementOne` and `consumeOne` on Postgres.

## Nits

1. `apps/auth/src/middleware/auth-rate-limit.ts:376-411` and `:413…` still rate-limit `/phone-number/send-otp` and `/phone-number/verify`, which now return 404. The tests that cover them (`auth-rate-limit.test.ts:208`, `credential-route-policy.test.ts:13-14`) are dead too. Remove them in a follow-up, or add a comment saying they are kept as defence in depth.
2. `packages/auth/src/plugins/jwt-oidc.ts:188` still mounts `buildPhoneNumberGuardPlugin`. It can never run now, so it could go. `buildPhoneNumberPlugin` has to stay for the schema fields, as the PR says.
3. `packages/auth/src/client.ts:137` still registers `phoneNumberClient()`, so the client exposes `sendOtp` / `verify` methods that can only 404.
4. `adapter-at-rest.test.ts` covers `twoFactor` only. Three cases have no test:
   - a sealed `account` field in a where clause;
   - `delete` and `deleteMany` with a sealed clause;
   - matching against a legacy row whose value was stored before the envelope and is not sealed (`openStored` passes it through).
5. `openStored` (`adapter-at-rest.ts:151`) uses `isEnvelopeSealed`, but `decryptFields` uses `startsWith("v1:")`. They agree today. Using one predicate in both places would stop them drifting apart.
6. The phone 404 test sends a fake session cookie. That is fine for proving the route-level 404. It does not show that a *valid* session is refused, but the 404 is returned before the session is checked, so this is cosmetic.

## Checked and correct

- **Layer.** The envelope wrapper is the only place that knows which columns are sealed. `buildDrizzleDatabase` applies it outermost, around the adapter factory's output (logical field names), and around every transaction adapter through `wrap(tx)`. The extra read for candidate rows uses the same `tx`.
- **Coverage.**
  - Every where-taking method is wrapped: `findOne`, `findMany`, `update`, `updateMany`, `delete`, `deleteMany`, `incrementOne`, `consumeOne` and `count`.
  - Every randomly sealed field is covered: `account.{accessToken,refreshToken,idToken,providerEmail}` and `twoFactor.{secret,backupCodes}`.
  - `oauthAccessToken` uses its deterministic fingerprint and now also reaches the newly wrapped methods.
- **Where Better Auth compares sealed columns.** In Better Auth 1.6.22, the only where clause on a sealed column is the backup-code swap (`two-factor/backup-codes/index.mjs:199`).
  - The `oidc-provider` and `mcp` clauses on `accessToken` / `refreshToken` are on `oauthAccessToken`, which is fingerprinted.
  - No app or package code builds such a where clause.
- **Encryption at rest.**
  - `incrementOne` seals `set`, and its result is opened.
  - The rewritten clause carries only ciphertext and ids, never plaintext.
  - The in-memory compare is between two values the server holds (the Better Auth-encrypted code list it just read), not attacker input, so the plain `===` leaks no timing about secrets.
  - The integration test asserts `v1:` on `secret` and `backupCodes` before and after the swap, and that the plaintext code never appears.
- **Fail-closed behaviour.**
  - A non-`eq` operator, OR, case-insensitive matching, a non-string value, no other narrowing clause, or more than 100 candidate rows each throw rather than guess.
  - A failure to open a value returns no match.
- **Sequential reuse is refused.**
  - Integration test: the first use gives `200` with a session, reusing the same code gives `401`, and a different code gives `200`.
  - Unit test: the stale-value swap returns `null`.
- **Existing sealed data still reads.** `decryptFields` is unchanged. Legacy unsealed values still match, because `openStored` passes them through and the rewritten clause compares them as stored.
- **Phone endpoints.**
  - Better Auth's `disabledPaths` check normalises trailing slashes.
  - I tried 15 variants (trailing and double slashes, `./`, query string, percent-encoded characters, upper case, `;`, an encoded slash). All returned 404.
  - LAX Account's phone flow (`apps/auth/src/services/account-phone.service.ts`) uses its own SMS port, not the plugin endpoints.
  - A repo-wide search found no caller in `apps/account`, `apps/web`, e2e or scripts. The only hits were the rate-limit branches in nit 1.
- **Tests fail without the fix.** I reverted the PR's `adapter-at-rest.ts` and `contracts.ts` locally and rebuilt `@auction/auth`.
  - The integration test failed with `expected 409 to be 200`, which reproduces P0-1.
  - The 3 new adapter compare-and-swap tests and the 2 phone 404 tests failed.
  - I restored the PR versions afterwards and pushed nothing to the PR branch.

## Commands run

Against a local Postgres 16 and Redis 7, with `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/auction_ci` and the other CI test variables.

- `pnpm install --frozen-lockfile`
- `pnpm turbo run build --filter=@auction/db...`, then `pnpm --filter @auction/db db:migrate` and `db:roles`
- `pnpm turbo run build --filter=@auction/auth-app^...`
- `npx vitest run --maxWorkers=2` in each package. No package skipped any tests, and the new integration test ran.

  | Package | Result |
  |---|---|
  | `packages/auth` | 703 passed |
  | `apps/auth` | 1876 passed |
  | `packages/identity-db` | 33 passed |
  | `packages/identity-contracts` | 332 passed |
  | `packages/identity-rp` | 68 passed |

- `pnpm turbo run typecheck lint --filter=@auction/auth --filter=@auction/auth-app`: 8/8 passed.
- Static-check guards, all passed: `pnpm exec biome check packages/auth/src apps/auth/src`, `pnpm lint:test-mocks`, `pnpm lint:deps`, `node scripts/check-layers.mjs`, `pnpm ci:identity-exit-criteria`, `pnpm lint:datetime`, `pnpm lint:z-schema-transform`.
- Reverting the fix hunks:
  - `git checkout origin/main -- packages/auth/src/adapter-at-rest.ts packages/auth/src/contracts.ts`
  - rebuild, then the integration and unit tests above (they fail as described)
  - `git checkout HEAD -- …` to restore
- Scratch tests, local only and deleted afterwards:
  - the phone path-variant probe;
  - the simultaneous-use integration probe, run with and without the envelope, and again with the prototype fix for F1.

Not run: gitleaks, actionlint and E2E. The PR changes no workflows or secrets.

Verdict: FIX FIRST

## Fixes after review

PR branch `fix/auth-envelope-cas-phone-endpoints`, now at `75e478b5`. It was already up to date with `main`, so no merge was needed. No screenshots were asked for.

| Item | Fix | Commit | Test that fails without it |
|---|---|---|---|
| F1 racing uses | A swap guarded by a sealed column (empty `increment`) goes through the adapter's `update`, whose guard Postgres re-checks. Counters keep `incrementOne`. Done as the review proposes. | `990a19dc` | Unit: the swap uses `update`, not `incrementOne` (fails without the fix). Integration: two simultaneous uses of one code give exactly one `200`, 8 runs. It failed on both of two runs against the old wrapper and passes now. |
| Nit 4 missing tests | Added cases for a sealed `account` field, `delete` / `deleteMany`, and a legacy unsealed row. | `990a19dc` | These cover existing behaviour, so they pass without any fix; they guard against regressions. |
| Nit 5 one predicate | `decryptFields` uses `isSealed`, as `openStored` does. | `990a19dc` | Behaviour-neutral (the predicates agree today), so there is no failing test. |
| Nit 1 rate-limit branches | Removed the two phone branches, the helpers only they used, and their dead tests. | `75e478b5` | New test: no phone-specific limit or subject lookup runs for the two routes. It fails with the old middleware. |
| Nit 2 guard plugin | Removed `buildPhoneNumberGuardPlugin` and its helper. | `75e478b5` | The existing `404` tests in `server.test.ts` cover the routes. A removal of unreachable code has no distinct failing test. |
| Nit 3 client methods | Removed the typed `phoneNumber.sendOtp` / `verify` from `AuctionAuthClient`. **Different from the review:** I kept `phoneNumberClient()` registered, because it also provides `signIn.phoneNumber` for the live `/phone-number/sign-in` route. | `75e478b5` | `tsc` rejects `client.phoneNumber.sendOtp` now (checked with a scratch file). Test files are excluded from `tsc`, so I did not commit a type test. |
| Nit 6 fake cookie | No change; cosmetic, as the review says. | none | none |
| F1 upstream report | Not done: this run cannot file issues outside the PR. The drizzle subquery-only guard still affects other guarded `incrementOne` / `consumeOne` calls on Postgres. Needs a follow-up. | none | none |

Evidence, against local Postgres 16 and Redis 7:
- `pnpm exec biome check .`: clean apart from 3 `staff-ui` warnings already on `main`.
- `pnpm turbo run typecheck lint --filter=@auction/auth --filter=@auction/auth-app`: 8/8.
- All `lint:*` guards in CI `static-checks`, including `lint:e2e-tags` and `lint:e2e-portfolio`, plus `ci:identity-boundary`, `ci:identity-extractability` and `ci:identity-exit-criteria`: pass.
- `vitest run --maxWorkers=2`: `packages/auth` 707 passed; `apps/auth` 1877 passed, including the integration suite.
- The PR body is updated.

## Final recheck (head 75e478b5)

An independent recheck of head `75e478b596f7`. This is the same head the fixes section names. `main` has since moved to `9cd61ee3` with one unrelated commit (#1707, in `apps/api` and docs). It merges cleanly, and nothing it touches is in the PR's paths.

Run against local Postgres 16 and Redis 7 with the CI env (`DATABASE_URL=…/auction_ci`, `REDIS_URL`), after `db:migrate` and `db:roles`.

### Each finding, proved by reverting the fix locally (nothing was pushed)

| Item | Status | Test that fails without the fix |
|---|---|---|
| P0-1 sealed where clauses | Fixed | I restored `main`'s `adapter-at-rest.ts` and `contracts.ts` and rebuilt `@auction/auth`. The integration test then failed with `expected 409 to be 200`. The 7 compare-and-swap unit tests in `adapter-at-rest.test.ts` failed too. |
| P1-3 phone endpoints | Fixed | With the same revert, both `server.test.ts` "returns 404 for the legacy phone endpoint" cases failed. |
| F1 racing uses | Fixed | I disabled only the `update` branch in `incrementOne` and rebuilt. The race test then failed on 3 of 3 runs, with two sessions from one code (`expected [ …(2) ] to have a length of 1 but got 2`). The unit test "swaps with a conditional update, not incrementOne" also failed. After restoring and rebuilding, the integration file passed 6 of 6 runs (8 racing pairs per run). |
| Nit 1 rate-limit branches | Fixed | Restoring `main`'s `auth-rate-limit.ts` makes both "applies no phone-specific limit" tests fail. |
| Nits 2, 4, 5 | Fixed | Cleanups, and tests that pass both ways. As stated in the fixes section. |
| Nit 3 client methods | Fixed, with one inaccuracy (see below) | `tsc` would reject a call; there is no runtime test. |

### Checked independently

- **Is the conditional update really re-checked on Postgres?** Yes. In `@better-auth/drizzle-adapter`, `update` builds `db.update(...).set(...).where(<full clause>).returning()`, so the guard is in the outer `UPDATE`. Postgres re-checks it on the new row version after a lock wait. `incrementOne` is still `WHERE id IN (SELECT … <guard> LIMIT 1)`.
- **Is the branch scoped correctly?** It is taken only when a sealed clause was rewritten, `set` is present and `increment` is empty. Better Auth 1.6.22's backup-code swap matches all three (`increment: {}`, `set: { backupCodes }`). The failed-attempt counter, which has an id-only where and a real increment, still uses `incrementOne`.
- **Encryption at rest.** `set` is sealed before the write, and the result is opened. The rewritten clause carries only ids and the ciphertext that was read. The integration test still asserts that both stored columns stay sealed and that the plaintext code never appears.
- **Removed guard plugin.** It also purged expired phone verifications. That purge still runs on the auth schedule (`create-auth-schedules.ts`) and the internal route, so nothing is lost.
- **Callers of removed code.** No code outside the PR references `buildPhoneNumberGuardPlugin`, `phoneNumber.sendOtp`, `phoneNumber.verify` or the two paths.

### CI-equivalent checks

All of these pass locally:
- `tsc --noEmit` in `packages/auth` and `apps/auth`
- `pnpm turbo run typecheck lint --filter=@auction/auth --filter=@auction/auth-app` (8/8)
- `pnpm exec biome check .`
- every `static-checks` guard in `ci.yml`, including `lint:e2e-tags`, `lint:e2e-portfolio`, `lint:test-mocks`, `lint:deps`, `ci:identity-exit-criteria`, `ci:identity-extractability` and `check-layers`
- `ci:identity-boundary` with the DB env set. It failed once without the env, as expected: CI provides it.

Tests (`vitest run --maxWorkers=2`):

| Package | Result |
|---|---|
| `packages/auth` | 707 passed |
| `apps/auth` | 1877 passed, including `backup-code-at-rest.integration.test.ts` |

Nothing was skipped.

GitHub checks on this head are all green, except `browser-gates`, which was still running when I checked.

There is no UI change, so there are no screenshots to check.

### Remaining items (none block)

1. **Wrong rationale for nit 3.** The fixes section and the PR body say `phoneNumberClient()` stays registered because it provides `signIn.phoneNumber` for a live phone sign-in route. But `/sign-in/phone-number` is already in `DISABLED_AUTH_ENDPOINT_PATHS`, and `server.test.ts` asserts it returns 404. Keeping the client plugin is harmless, since every call it can make is refused at the route. The typed `signIn.phoneNumber` in `AuctionAuthClient` is dead surface, so a follow-up can drop it, and the PR wording should be corrected. This is not a security issue.
2. **The drizzle adapter's subquery-only guard** still applies to other guarded `incrementOne` calls on Postgres, such as counters with a ceiling. Guarded `consumeOne` is a delete, and a delete that waited on the lock finds the row already gone, so it is not affected. This was already on `main` and is outside this PR. It still needs the upstream report or a patch in `patches/`.
3. Nit 6 (fake session cookie in the 404 test) is cosmetic and unchanged.

Verdict: SHIP
