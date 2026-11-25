# Review: #1725 — staff two-step, policy switch, seller money guard (I-13, R-AA3, A-18, R-PS1)

## Summary

The PR adds three specs and a `staff-policy-chromium` project.

- `staff-two-step-required.spec.ts` (`@journey`) is the strongest. It really proves an unenrolled staff sign-in lands on `/two-factor/setup?required_by=staff`, and it would fail if the policy were skipped.
- `org-roles-seller-money-guard.spec.ts` (`@roles`) is correctly `fixme`'d. Un-fixme'd on main, capture answers **200 `{"ok":true}`**; with #1720 merged in it passes. Its UI half is vacuous, though.
- `admin-staff-security-policy.spec.ts` (`@roles`) covers the switch and confirm dialog, but its read-only half cannot fail.

The blocker: **both policy specs change the policy with the run's saved staff session, and that write is a step-up action.** Once that session is older than 15 minutes, which is normal later in the CI runs, both specs fail. All pass with freshly minted sessions.

## Findings

1. **Policy writes use the saved staff session, but `PUT /admin/security/staff-two-factor` needs a sign-in less than 15 minutes old** — `apps/web/e2e/admin-staff-security-policy.spec.ts:26`, `apps/web/e2e/staff-two-step-required.spec.ts:71-81`
   - *Failure scenario:* the route is in `DANGEROUS_STAFF_ACTIONS` (`security.staff-two-factor-policy`, category `sign_in_protection`). Sessions are minted once by `prepare-e2e-auth-states.mjs` before the suite. In the PR gate, `staff-policy-chromium` runs after all of `staff-chromium`, and in the weekly suite it can come up to about 45 minutes in. To reproduce, I restarted the API with `STAFF_STEP_UP_MAX_AGE_SECONDS=60` and used sessions a few minutes old:
     - `staff-two-step-required` fails with "policy write answered 403" (`step_up_required`).
     - A-18 fails at "confirming changes the policy": the step-up prompt opens instead of the "now required/optional" toast.

     With fresh sessions both pass, so results depend on suite order and runtime.
   - *Fix:* follow the repo's convention for step-up actions (see `admin-deliveries-quote.spec.ts:49-50`, "A fresh sign-in, so the step-up check sees a recent one"). Start from an empty storage state and `staffLogin(page)` (or `loginWithCredentials` with `PLAYWRIGHT_STAFF_*`) in the policy-changing context, inside each test. Keep `flushAuthRateLimits()` before it.

2. **While the policy is on, concurrent staff password sign-ins elsewhere in the weekly run are sent to two-step set-up** — `apps/web/playwright.config.ts:122-131`
   - *Failure scenario:* the seeded database has no `two_factor` rows, so no staff account is enrolled. `e2e-stabilization.yml` runs with `CI=true`, which means 2 workers. The project-level `workers: 1` only serialises inside `staff-policy-chromium`; it does not stop `staff-chromium` running alongside it. Some `staff-chromium` specs sign in afresh by password (for example `admin-deliveries-quote.spec.ts` and `admin-deliveries-fulfilment.spec.ts`, both `@journey`). If one of those sign-ins overlaps the window in which `staff-two-step-required`, or A-18 starting from "Optional", has turned the policy on, that sign-in lands on `/two-factor/setup` and the unrelated spec fails. The comment on the project ("run one at a time") does not hold across projects. In the PR gate (`--workers=1`) this cannot happen.
   - *Fix:* run the policy-changing specs where nothing else signs in. One option: `--grep-invert` them from the main stabilization run and add a separate step `playwright test --project=staff-policy-chromium --no-deps --workers=1` after it, with the same for `test:e2e:pr` if you want symmetry. Alternatively, make the specs depend on and run after the other staff projects. Keep the policy-on window as short as it is now.

3. **The read-only test passes before the page has decided access** — `apps/web/e2e/admin-staff-security-policy.spec.ts:96-99`
   - *Failure scenario:* `gotoAdminPath` returns at `domcontentloaded`. At that moment the URL is still `/admin/settings/security` and the page shows "Loading…", so `toHaveCount(0)` on the switch is satisfied immediately. If a regression let read-only staff see the page, the test would still pass whenever the assertion ran before the content rendered.
   - *Fix:* assert the denial positively. On the seeded stack, read-only staff end on `/admin/no-access?from=%2Fadmin%2Fsettings%2Fsecurity` with the heading "You don’t have access to Security". Use `await expect(page).toHaveURL(/\/admin\/no-access/)` plus that heading, then the `toHaveCount(0)`.

4. **The seller guard's UI step can never fail: it checks the buyer's own purchases page** — `apps/web/e2e/org-roles-seller-money-guard.spec.ts:76-82`
   - *Failure scenario:* R-PS1's plan row says the estate owner, acting for the estate, opens **the buyer's unpaid invoice** (the seller-side view) and sees no mark-paid or refund action. The spec opens `/purchases` instead, which is the organisation's own purchases list and never renders staff money actions. It also asserts `toHaveCount(0)` straight after `goto`. So the step passes even if a seller-side "Mark paid" button appeared.
   - *Fix:* open the seller-side page that shows the inserted payment (the sale/lot invoice view for `lotInvoiceNorthbank` as the approved organisation). Wait for a known element on it (the invoice amount or row), then assert the buttons are absent. If no seller-side invoice page exists, drop the UI step and say in the plan row that the server refusal is the check.

5. **A-18's audit-trail claim is not checked** — `apps/web/e2e/admin-staff-security-policy.spec.ts:12-14`
   - *Failure scenario:* the header says "the audit trail records who changed it", and plan row A-18 requires an `/admin/audit` entry, but nothing asserts it. A regression that dropped the audit event would pass.
   - *Fix:* after confirming, check `/admin/audit` (or the audit API) for the policy change with the administrator as actor. Otherwise remove the sentence from the header and mark the audit part as manual in the A-18 row. The row currently lists "policy page, confirm, restore, read-only staff refused", which is accurate.

## Nits

- `org-roles-seller-money-guard.spec.ts:22`: the doc comment on `TestPayment` ("A buyer and their account, taken from any seeded payment…") describes the insert, not the `{ id }` type.
- `org-roles-seller-money-guard.spec.ts:39-46`: the insert copies from `payment … limit 1` without checking `rowCount === 1`. On a seed with no payments it inserts nothing and the test fails with a confusing 404 instead of saying the fixture is missing.
- `org-roles-seller-money-guard.spec.ts:105`: `owner.close()` is not in a `finally`, unlike the other specs.
- `org-roles-seller-money-guard.spec.ts:72`: the `fixme` names R-PS1. Add "fixed by #1720" so it is obvious when to remove it. Verified: with #1720 merged locally it passes un-fixme'd, with both capture and refund at 403 and the status unchanged.
- `staff-two-step-required.spec.ts:96-97`: `waitForLoadState("networkidle").catch(() => {})` is the kind of wait the repo avoids, and the "good day" heading check is weak. The URL assertion that follows is the real check, so prefer `await expect(admin.page).not.toHaveURL(/\/admin(\/|$|\?)/)` with its auto-wait and drop the networkidle line.
- A-18's plan row names `staff-auction-mgr@` as the account that cannot open the page, but the spec uses `staff-readonly@`. Either is fine, but the row and the spec should agree.

## Checked and correct

- I-13/R-AA3 is a real regression check. On the seeded stack, `staff-auction-mgr@lax.bid` (seeded, no authenticator) signs in by password, lands on `/two-factor/setup?required_by=staff` and cannot reach `/admin`. If the policy were skipped, `waitForURL(/two-factor\/setup/)` would time out.
- The policy is restored in `finally` in both specs. After the stale-session failures the policy was unchanged, because the write was refused before anything changed.
- R-PS1 `fixme` is accurate. On main the seller owner's capture answers 200 `{"ok":true}`, matching the comment about `payment-admin-ops.ts`. Main + #1720 → refused, test passes.
- Test data: one `payment` row with a random id, deleted in `finally`. It has no Stripe ids, so no Stripe call is possible, and the stack has no Stripe keys. Seeded `@lax.bid` accounts only; the unenrolled-staff credentials can be overridden by env.
- Routing: `admin-staff-security-policy` is removed from `staff-chromium` and `staff-two-step-required` is added to `public-chromium`'s ignore list. Each spec runs in exactly one project (`check-e2e-project-routing` ok). `staff-policy-chromium` depends on `setup-staff` and `setup-readonly`, both of which `prepare-e2e-auth-states.mjs` mints for the `--no-deps` CI runs.
- Tiers: A-18 and R-PS1 are `@roles`, so they are in the PR gate (`test:e2e:pr`). I-13/R-AA3 is `@journey`, in the weekly stabilization run. Both jobs exist.

## Commands run

Seeded local stack as in `e2e-stabilization.yml` (api, auth-app, web, ws; `db:seed:local`; `prepare-e2e-auth-states.mjs`; `PLAYWRIGHT_AUTH_PREPARED=1`).

- `playwright test e2e/admin-staff-security-policy.spec.ts e2e/staff-two-step-required.spec.ts e2e/org-roles-seller-money-guard.spec.ts --no-deps --workers=1 --trace off` with fresh sessions → 3 passed, 1 skipped (R-PS1 fixme)
- The same two policy specs with the API at `STAFF_STEP_UP_MAX_AGE_SECONDS=60` and sessions older than that → both failed (finding 1)
- Read-only probe → URL still `/admin/settings/security` showing "Loading…" when the assertion runs; final URL `/admin/no-access?from=…`, heading "You don’t have access to Security" (finding 3)
- R-PS1 un-fixme'd on main (temporary copy, deleted) → capture 200 `{"ok":true}`
- Local throwaway build of main + #1718 + #1720 (never pushed) → R-PS1 un-fixme'd passed
- `select … from two_factor` on the seeded DB → no enrolled accounts (finding 2)
- `pnpm check:e2e-tags` (tags and project routing) → ok
- `pnpm check:e2e-portfolio` → ok
- `pnpm typecheck` → ok
- `biome check` on the four changed TS files → ok

Verdict: FIX FIRST

## Fixes after review

- Finding 1 (stale sessions): both policy specs now sign the administrator in again inside the test (`staffLogin`, with an empty saved state and `flushAuthRateLimits()` first), so the step-up check sees a recent sign-in. The two-step spec uses the sign-out fixture, so that sign-in is ended afterwards.
- Finding 2 (concurrent sign-ins): both policy describes carry a `@staff-policy` tag. `test:e2e:stabilization` now has `--grep-invert @staff-policy`; a new `test:e2e:staff-policy` script runs them alone on the `staff-policy-chromium` project with one worker, and `e2e-stabilization.yml` runs it as a step of its own after the main run (same shard split, blob reports kept together). The PR gate already runs with one worker, so it is unchanged. The comment on the project in `playwright.config.ts` and the e2e README say why.
- Finding 3: the read-only check now waits for `/admin/no-access` and the "You don't have access to Security" heading before it asserts the switch is absent.
- Finding 4: there is no seller-side invoice page in the product (the money actions exist only in Bid admin), so the vacuous `/purchases` check is dropped. The spec now says the server refusal is the check, and plan row R-PS1 says the seller-side view is by hand. The acting-as-owner step stays.
- Finding 5: A-18 now opens `/admin/audit` after confirming and expects the newest row to be "Two-step verification policy changed".
- Nits: fixed the `TestPayment` comment; the insert checks `rowCount === 1` and says the fixture is missing; `owner.close()` is in a `finally`; the R-PS1 `fixme` names #1720 and stays in place; the `networkidle` wait is replaced by `expect(...).not.toHaveURL(...)`; plan row A-18 now names `staff-readonly@`, matching the spec.
- Checked locally on the seeded stack: the three specs gave 3 passed, 1 skipped (R-PS1 `fixme`), twice in a row; R-PS1 un-fixme'd on main still fails with capture answering 200 (temporary copy, deleted); `check:e2e-tags`, `tsc --noEmit`, `biome check` and `check:e2e-portfolio` clean; the stabilization grep lists neither policy spec. I did not reproduce the old-session failure with a shortened step-up age; the fix follows the repo's convention for step-up actions.

## Final recheck

Checked only findings 1 to 5, the nits and the "Fixes after review" section, at `caf127b9` (merge base `5f544eb2`). Seeded local stack built as in `e2e-stabilization.yml` (flags off), with sessions from `prepare-e2e-auth-states.mjs` and `PLAYWRIGHT_AUTH_PREPARED=1`.

- **Finding 1 is fixed.** The step-up window is the fixed constant `STAFF_STEP_UP_MAX_AGE_SECONDS = 900` in `@auction/identity-contracts`, not an environment variable, so I aged the saved sessions past 15 minutes (about 05:08 to 05:24 UTC) and ran both versions of the two policy specs with `--retries=0`:
  - The old version (`3800bbc5`) failed both administrator tests: the saved staff session no longer worked (`/api/auth/me=401`).
  - The new version passed all 3 tests, twice. Each administrator test signs in through `staffLogin` from an empty saved state.
  - I also checked that the new specs' sign-out does not end the shared saved staff session: after a fresh `prepare-e2e-auth-states.mjs` and a full run of the policy specs, `staff.json` still answers `/api/auth/me` 200. Sign-out is off in CI anyway (`signOutEnabled` is false when `CI` is set).
- **Finding 2: the isolation is correct, but the new workflow step skips whenever the main run fails.**
  - What works:
    - `playwright test --list` with the stabilization grep and `--grep-invert @staff-policy` lists neither policy spec.
    - `test:e2e:staff-policy` lists exactly the 3 policy tests, split 2 and 1 across `--shard=1/2` and `--shard=2/2`.
    - `PWTEST_BLOB_DO_NOT_REMOVE` is honoured by the pinned Playwright's blob reporter (`lib/reporters/blob.js:101`), and the report names are distinct (`<mode>-policy-<shard>`).
  - The gap: `.github/workflows/e2e-stabilization.yml:143` ("Staff policy specs, on their own") has no `if:`. GitHub Actions skips a step when an earlier one failed, so in any week with a single failure or retry-exhausted flake in the main stabilization step, I-13/R-AA3 (`@journey`, run only here) and the stabilization copy of A-18 do not run at all, and the merged report has no result for them. The upload steps below it already use `if: ${{ !cancelled() }}`.
- **Finding 3 is fixed.** The read-only test now waits for `/admin/no-access` and the "You don't have access to Security" heading before it checks that the switch is absent. It passed in all runs.
- **Finding 4 is fixed.** The vacuous `/purchases` money-button check is gone. The spec header and plan row R-PS1 say the server refusal is the check and the seller-side view is checked by hand. The `fixme` names #1720.
- **Finding 5 is fixed for CI.** A-18 opens `/admin/audit` and expects the newest row to be "Two-step verification policy changed". Each CI job starts from a fresh database, and nothing else in its run writes that event first. If the event were dropped, the restore in `finally` would write none either, so the retry would fail as well.
  - It is weak on a reused database: every run writes the same label for both the change and the restore (`domain_events` showed eight in a row here), so locally a rerun could match an earlier run's row. It also does not check the actor. This is a nit, not a blocker.
- Nits from the review: all done (`TestPayment` comment, `rowCount === 1` guard, `owner.close()` in `finally`, `fixme` names #1720, the `networkidle` wait replaced by `not.toHaveURL`, plan row A-18 names `staff-readonly@`).
  - New nit: the R-PS1 test title still says "the owner sees no mark-paid or refund action and the server refuses both" (`org-roles-seller-money-guard.spec.ts:69`), but the UI half was removed.
- The three specs (`admin-staff-security-policy`, `staff-two-step-required`, `org-roles-seller-money-guard`) with `--no-deps --workers=1 --trace off`: 3 passed and 1 skipped (the R-PS1 `fixme`), twice in a row.
- `pnpm lint:e2e-tags` (tags and project routing): ok. `tsc -p apps/web/tsconfig.json --noEmit`: ok.

Remaining before merge:

1. `.github/workflows/e2e-stabilization.yml:143`: add `if: ${{ !cancelled() }}` to the "Staff policy specs, on their own" step, so the policy specs still run, and still reach the blob report, when the main stabilization step has failed.

Optional, not blocking: anchor A-18's audit check to this run (for example, count the "Two-step verification policy changed" rows before and after, or check the newest row's time and actor), and drop "sees no mark-paid or refund action" from the R-PS1 test title.

Verdict: FIX FIRST

## Fixes after final recheck

- Open item 1: `.github/workflows/e2e-stabilization.yml`, step "Staff policy specs, on their own", now has `if: ${{ !cancelled() }}`, so the policy specs still run and reach the blob report when the main stabilization step has failed.
- Left as they were (optional, not blocking): anchoring A-18's audit check to the run, and the R-PS1 test title. R-PS1 keeps its `fixme` because #1720 is not merged on `main` yet; remove it when it merges.
- Checked locally on the seeded stack: `pnpm lint:e2e-tags` ok; `tsc --noEmit` shows no errors in the source, only in generated `.next/types` files left by a build of newer `main` (they name a route this branch does not have); the three specs with `--no-deps --workers=1 --trace off` gave 3 passed, 1 skipped (R-PS1 `fixme`), twice in a row.

## Final recheck 2

I checked only the open item from the final recheck, "Fixes after final recheck" and the merge with main (in `docs/pr-notes/pr-1725-notes.md`), at head `7e95a5d0`. That head includes the merge of `origin/main` at `94e175c1`, which contains #1720, and the branch is not behind main.

**Fix after final recheck (correct).** The step "Staff policy specs, on their own" in `.github/workflows/e2e-stabilization.yml` now has `if: ${{ !cancelled() }}`.

**R-PS1 `test.fixme` (gone)**
- Commit `7e95a5d0` deletes the `fixme` and its comment. `org-roles-seller-money-guard.spec.ts` has no `fixme` left.
- `pnpm lint:e2e-tags` (tags and project routing) is ok.

**Spec runs on the seeded local stack.** I set up the stack as `e2e-pr.yml` does:
- a fresh database, migrated and then seeded with `db:seed:local`;
- role grants and the OIDC clients configured;
- api, auth-app and web built and started;
- sessions from `prepare-e2e-auth-states.mjs`, with `PLAYWRIGHT_AUTH_PREPARED=1`.

I ran `admin-staff-security-policy`, `staff-two-step-required` and `org-roles-seller-money-guard` with `--no-deps --workers=1 --retries=0 --trace off`, twice in a row. Both runs gave **4 passed, 0 skipped**, and R-PS1 now runs and passes.

**The R-PS1 test fails without #1720.** I put #1720's API source files and `packages/types/src/admin-access.ts` back to their versions before #1720, rebuilt and restarted the API, and ran the spec. It failed with `capture answered 200`, where 403 was expected. I then restored the files and the worktree is clean.

**Merge with main (correct)**
- The conflict in `docs/design/bid-auth-e2e-test-plan.md` is resolved as the notes say.
- R-AA4 is identical to main.
- R-AA3, I-13 and A-18 keep this branch's wording.

**CI on `7e95a5d0`.** All checks are green, including `browser-gates`, which runs the `@roles` PR gate where R-PS1 now runs, and `ci-result`. `account-browser-gates` and `art-browser-gates` were skipped by path filter.

**Not blocking**
- Two rows in `docs/design/bid-auth-e2e-test-plan.md` still say R-PS1 is `fixme`:
  - line 618, the R-PS1 row: "marked `fixme` until #1720 merges";
  - line 823, the new-spec table: "(`fixme` until #1720 merges)".

  Both should now say the spec runs.
- The PR adds `docs/pr-notes/pr-1725-notes.md`, and this directory does not exist on `main`. Drop the file before merging, or the squash will add it to `main`.
- From the last recheck: the R-PS1 test title still mentions "sees no mark-paid or refund action". The A-18 audit check is not tied to this run.

Verdict: SHIP

## Merge with main 2

Merged `origin/main` into `e2e/p0-payments-staff` after #1724 merged (normal merge commit, no rebase). Pushed as `ee8db280`.

**Conflict.** Only `docs/design/bid-auth-e2e-test-plan.md` conflicted, in the new-spec table. Resolved by taking main's longer `bid-live-two-bidders.spec.ts` row and this branch's three rows for the staff and org-role specs (with their `written` markers). The workflow, `package.json`, `playwright.config.ts` and README merged without conflict and keep both PRs' entries.

**Checks after the merge.**
- `lint:e2e-tags` (with project routing) and `lint:e2e-portfolio`: ok.
- `biome check .`: no errors (3 warnings).
- `tsc` for `@auction/web` (via `turbo typecheck`): clean.
- Seeded local stack (Postgres, Redis, API, auth, web, ws): `staff-two-step-required` and `admin-staff-security-policy` pass under `staff-policy-chromium`; `org-roles-seller-money-guard` passes.

The non-blocking items above are unchanged. Verdict: SHIP
