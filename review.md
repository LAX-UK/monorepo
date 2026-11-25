# Review: PR #1731 (`fix/r2-auth-p2-bundle`)

This review checks the PR against the P2 section of `origin/review-notes-audit-r2-auth-account:audit.md` (N-P2-1 to N-P2-11). The PR head is `5e763e1a`, on base `932e77db`. The PR has 2 commits.

## How it was checked

- I read both commits, every caller of the changed code, and the web client for the changed route.
- `apps/api` `src/routes/legal-entity-members.routes.test.ts` passes on the PR head: 46 tests, `--maxWorkers=2`.
- `apps/auth` `src/lax-account-origin.test.ts` passes: 2 tests.
- Revert check on `5e763e1a`: with `apps/api/src/routes/legal-entity-members.ts` put back to `origin/main`, the new test "refuses to turn the requirement off without a recent sign-in" fails. The other 45 tests pass. So the test does catch the bug.
- Neither fix touches Postgres or Redis. Local Postgres 16 and Redis were running for the companion review (#1732). This PR needed neither.

## Commit by commit

### `9602b59c` fix(auth): default LAX_ACCOUNT_ORIGIN for email-change confirmation links (N-P2-3)

- **Correct.** `resolveLaxAccountOrigin` and `accountEmailChangePage` now give the same default to three users: the security notice, the Account email-change page and the staff email-change page. With the variable unset, the Account side of email change is now always registered, so the 503 `channel_unavailable` from the audit is gone.
- **Secure.** The default is the fixed production Account origin. `env.ts` still validates a configured value as a URL. Production already refuses localhost and plain HTTP for the configured URLs.
- **Clean.** Small pure helpers, with one source of truth for the trailing-slash handling.
- **Test.** The helper test fails without the commit, because the helpers don't exist there. It does not cover the wiring in `index.ts`. If you put the old conditional back in `index.ts`, the test still passes.
- **Nits (not blocking):**
  - `apps/auth/src/container/mount-oidc-routes.ts:362` still computes the origin inline. The PR leaves it alone because open PRs touch that file. Fold it into `resolveLaxAccountOrigin` once those PRs land.
  - `apps/auth/src/container/create-auth-issuer.ts:189` (`sessionsSettingsUrl`) still falls back to Bid's retired `/dashboard/settings/sessions` page, not to the Account default. That is inconsistent with this fix. It only works because of Bid's 308 redirect.
  - With the variable unset, dev and CI stacks now email links to the production Account origin. The security notice already did this, so nothing new, but the e2e workflows should set `LAX_ACCOUNT_ORIGIN` explicitly.

### `5e763e1a` fix(api): require a recent sign-in to turn off an organisation's two-step policy (N-P2-2, recent sign-in part)

- **The API change is right.** Relaxing the policy now goes through `createRequireRecentPasswordAuth(PASSWORD_REQUIRED_POLICY)`. Tightening it is unchanged. The check runs after `requireAuth`, `requireContext` and body validation. The capability check stays in the service. The step-up middleware fails closed on a missing session (401) and on identity-service errors (503). There is no bypass on any path through the route.
- **Clean.** Using the existing middleware is right. The inline wrapper that picks the check from the body is small and commented. `identityIssuer` is added to the route slice, which follows interface segregation.
- **Test.** The test covers three cases: stale and missing proof are refused, recent proof is allowed, and turning the policy on needs no proof. The case of an owner with no password (`hasCredential: false`, answered with `credential_required`) is not covered.
- **Blocking: the only client can no longer turn the policy off for most owners, and it shows the wrong error.**
  - `apps/web/src/lib/security/two-factor-policy.actions.ts` `setOrgTwoFactorPolicyAction` maps every non-OK answer through `failure(status)`. A 403 becomes "You don't have permission to change this." `two-step-policy-panel.tsx` shows that text and offers no next step.
  - After this commit, an owner more than 10 minutes past their last password proof gets that message (`AUTH_TIMINGS.recentPasswordProofMaxAgeSec` is 600). They have no way to re-confirm and are told, wrongly, that they lack permission.
  - An owner with no password (social or passkey sign-in) gets `credential_required` under `PASSWORD_REQUIRED_POLICY`. They can never turn the policy off, and they see the same wrong text.
  - No web component uses the client step-up coordinator (`withStepUp` / `useStepUpCoordinator`). Nothing else in this flow handles `recent_auth_required`.
  - Compare the staff switch, `setStaffTwoFactorPolicyAction`. It detects its step-up refusal and returns `errorCode`, and the page sends the person through hosted re-authentication.

## Skipped and deferred lists

These are reasonable overall, with the notes below.

- **N-P2-1 (deferred because of open PRs #1722, #1728 and #1730).** Deferring is acceptable. This is the most security-relevant P2 left open in this area, though. It overlaps the bid-money-staff audit's N28, which #1732 also skips. Track it as one item and schedule it for the next batch after those PRs merge. Don't leave it in two skipped lists.
- **N-P2-2, member notice.** Skipping is fine (template and recipient decision). The PR body should say plainly that the notice half is still open, so that N-P2-2 is not closed.
- **N-P2-4, N-P2-5, N-P2-6, N-P2-11.** The reasons are sound: an API-semantics decision, a migration, CI infrastructure, and environment-only work.
- **N-P2-7, N-P2-8, N-P2-9.** These are out of scope here. N-P2-8 is fixed in #1732 (`14919c20`). N-P2-7 and N-P2-9 should be named in a tracked list so they are not lost.
- **N-P2-10.** The reason is partly wrong. `purgeEmailSnapshots` clears `vars` 30 days after queueing, but only on finished rows that hold a recipient snapshot. Rows resolved from the account are not purged until the account is erased. And 30 days is longer than the 7-day token life, so the purge does not shorten the exposure. Also, "clearing at send time would break retries" does not apply to rows already `sent`. Keeping this as a retention decision is acceptable, but fix the reason.

## Required fixes

1. **`setOrgTwoFactorPolicyAction`**
   - On a 403, read the body's `code`.
   - For `recent_auth_required` or `credential_required`, return `{ ok: false, error: "Recent sign-in required", errorCode: code }`. Keep "You don't have permission…" for other 403s only.
   - Add an action test for both codes and for a plain 403.
2. **`TwoStepPolicyPanel`**
   - When `errorCode` is `recent_auth_required`, send the owner through hosted re-authentication, then back to the organisation security page. Use `buildHostedLoginStartHref({ next, intent: "reauth" })`, the same as the staff switch, or wrap the save in `withStepUp` with the step-up coordinator.
   - Check that this re-authentication refreshes the proof that `stepUpStatus` reads (`last_password_auth_at`). If it does not, the owner loops.
3. **Owners without a password must not be locked out.**
   - Either gate the route on the hosted step-up freshness the staff switch uses, which works for every sign-in method, or show a "Set a password to make this change" message with a link to Account security for `credential_required`.
   - Add a route test with `hasCredential: false` for whichever behaviour you choose.

Optional: a test that asserts the `index.ts` wiring for the Account confirmation page, and the two origin follow-ups above.

Verdict: FIX FIRST

## Fixes after review

1. `setOrgTwoFactorPolicyAction` now reads the 403 body's `code`. `recent_auth_required` and `credential_required` come back as `{ ok: false, error: "Recent sign-in required", errorCode }`; any other 403 keeps the permission message. Tests in `two-factor-policy.actions.test.ts` cover both codes, a plain 403 and success.
2. `TwoStepPolicyPanel` sends the owner through hosted re-authentication (`buildHostedLoginStartHref({ next, intent: "reauth" })`) on `recent_auth_required`, returning to the same page. The hosted re-authentication is a fresh sign-in (`prompt=login`); the password sign-in path stamps `last_password_auth_at`, which is what `stepUpStatus` reads, so a password owner does not loop. Panel tests assert the redirect target.
3. Owners without a password: chose the message route. On `credential_required` the panel shows "Set a password to make this change." with a link to Account security. A route test with `hasCredential: false` covers both directions (turning off is refused with `credential_required`, turning on is allowed).

Each web test fails with its source change reverted (4 failures).

Checks: tsc (api, web), biome, all `ci:verify` static-check guards, `legal-entity-members.routes.test.ts` (48 tests) and the web action and panel tests, all with `--maxWorkers=2`. No Postgres or Redis path changed. Main was merged into the branch (clean). Not done: the optional `index.ts` wiring test and the origin follow-ups.

## Final recheck

Head checked: `36f48009`, on base `94e175c1`. Scope: only the review's required fixes and "Fixes after review". Node 22, `--maxWorkers=2`. Postgres and Redis were running, but neither fix touches them.

### The fixes

1. **`setOrgTwoFactorPolicyAction`.** It reads the 403 body's `code` from a clone of the response, after the request returns and before the generic `failure()` mapping.
   - `recent_auth_required` and `credential_required` come back as `{ ok: false, error: "Recent sign-in required", errorCode }`. Any other 403 keeps the permission message.
   - These are the exact codes `require-recent-password-auth.ts` answers with (`credential_required` when there is no password, and `recent_auth_required` when the proof is stale or missing).
   - Correct.
2. **`TwoStepPolicyPanel`.**
   - On `recent_auth_required`, it sends the owner to `buildHostedLoginStartHref({ next: <current path and query>, intent: "reauth" })`. That is the same hosted re-authentication the staff switch uses, and it comes back to the same page.
   - On `credential_required`, it shows "Set a password to make this change." with a link to Account security (`laxAccountUrl("/account/security")`).
   - Correct.
3. **Owners without a password.** The message route was chosen, which the review allowed. The new route test with `hasCredential: false` shows that turning the policy off is refused with `credential_required` and turning it on is allowed.

### Revert check

- With `two-factor-policy.actions.ts` and `two-step-policy-panel.tsx` put back to `64e305d5`, keeping the new tests: **4 of 10 fail.** These are both action error-code cases and both panel cases: the re-authentication redirect and the set-a-password message.
- With the fix restored, 10 of 10 pass.
- `apps/api` `legal-entity-members.routes.test.ts` passes: 48 tests.
- The `hasCredential: false` route test has no source change to revert. It pins behaviour that already existed in the API from `5e763e1a`.

### CI

All checks on head `36f48009` are green. `ci-result` is success. `browser-gates` is success, with every gate step passed. `account-browser-gates`, `test`, `static-checks`, both `api vitest` shards, all 8 `web vitest` shards, the build, `home-lighthouse` and the shop smoke jobs pass. `art-browser-gates` is skipped by path filter. Nothing is red.

### Remaining (not blocking, PR text only)

- The PR body still gives the old N-P2-10 reason ("clearing at send time would break retries"). Correct it as the review asked.
- The PR body does not yet mention the web fix (`36f48009`).
- The PR body should say plainly that N-P2-2's member-notice half stays open.
- The optional `index.ts` wiring test and the two origin follow-ups were not done. The review marked them optional.

Verdict: SHIP
