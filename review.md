# Review: PR #1733, P0 E2E batch 2

- PR: #1733, `e2e/p0-batch-2` at `420b2d89` (base `main` at `049241f9`)
- Checked against: `docs/design/bid-auth-e2e-test-plan.md` (sections 3, 4 I/X/B, 4R, 6.3)
- Reviewed: 2026-11-25. One independent pass. Nothing was pushed to the PR branch.

## How it was run

Both stacks were seeded on a local Postgres 16 and Redis 7, as the CI workflows do:

- **Account stack**, as `account-e2e-pr.yml` on the PR branch: `db:seed:local`, `demo-full`,
  `check-accounts`, the Shop catalogue and acceptance portal, then auth, api, shop-api and account.
- **Bid stack**, as `e2e-stabilization.yml`: `db:seed:local`, then api, auth, web and ws (the
  realtime server, which `bid-place-and-outbid` needs). Sessions came from
  `prepare-e2e-auth-states.mjs`.

Each run used `--retries=0`, so the CI setting of 2 retries could not hide a flaky pass.

| Spec | Run 1 | Run 2 |
| --- | --- | --- |
| `apps/account/e2e/account-two-step.spec.ts` (2 tests + 1 fixme) | pass (fixme skipped) | pass (fixme skipped) |
| `apps/account/e2e/account-deletion.spec.ts` | pass | pass |
| `apps/account/e2e/account-sign-out.spec.ts` | pass | pass |
| `apps/web/e2e/bid-sign-in-out.spec.ts` | pass | pass |
| `apps/web/e2e/bid-place-and-outbid.spec.ts` | pass | pass |
| `apps/web/e2e/sale-registration-approval.spec.ts` | pass | pass |

`pnpm lint:e2e-tags`, `pnpm lint:e2e-portfolio` and `biome check` on both `e2e` folders also pass.
After both runs nothing was left behind: no throwaway `e2e-*@example.test` people, no lot
number 9998, and no registrations on the hybrid sale.

## Checks

| Check | Result |
| --- | --- |
| Tier tags | All six use `@journey`, which matches the plan's tag for new journeys. The Bid ones are picked up by `test:e2e:stabilization` (weekly). The Account ones run in the Account PR gate. |
| Fixtures | Bid specs use the existing `roleAuthState`, `openAs`, `ORGANISATION_JOURNEY_*`, `seededHybridSaleId` and `helpers/test`. Account specs use `signInAccount`, `signedOutState` and `flushAuthRateLimits`. The new helpers (`throwaway-person`, `totp`, `test-lot`) follow patterns that already exist in the repo (see fix 5). |
| Sleeps | None. Waits are on conditions (`expect`, `toPass`, `expect.poll`, `waitForURL`, `waitForRequest`). The one `setTimeout` is a 250 ms step inside a bounded database poll (`untilFound`), not a fixed wait. |
| Deterministic data | Yes. Each run gets a new random-email person or a new random-id lot, and the next 30-second window's TOTP code. Seeded rows are cleared before and after the registration spec. |
| Signs out what it signs in | Yes. Saved-session contexts are never signed out, as `apps/web/e2e/README.md` requires. |
| Bug text | The fixme describes the symptom only. It gives no exploit detail. |

## Plan id coverage

| Spec | Claims | What it really drives end to end | Verdict |
| --- | --- | --- | --- |
| account-two-step | X-05, I-11, I-12, R-AA1 | Hosted set-up from Account with a real TOTP; wrong code refused; backup code signs in once and is refused the second time; an authenticator code completes the challenge. | Real for set-up, the challenge and backup-code reuse. **Partial for X-05**: regenerating codes, an old code refused after regenerating, and turning two-step off are not covered. **Partial for R-AA1**: the backup-code half of step-up (X-06) is not covered. |
| account-deletion | X-11 | Typed confirmation, scheduled-deletion notice on `/account` and `/account/security`, "Cancel deletion". | Real, but the step "offers a data download first" asserts no download. The step-up part of X-11 is not reached (the sign-in is fresh), and the email stays manual. |
| account-sign-out | X-02 (sign-out half), I-07 | Avatar-menu sign-out ends the session and a new authorize starts. | The menu sign-out is real. **The "forged sign-out changes nothing" step proves nothing** (fix 1). |
| bid-sign-in-out | I-04, I-07 | Hosted sign-in, `/api/auth/me` returns 200, the cookie is host-only and httpOnly, GET logout and cross-origin POST change nothing, menu sign-out, then `/bids` redirects to sign-in. | Real. These request checks use `page.request`, which carries the session, so they are meaningful. I-07's "back to `/`" and "other tabs update" are not asserted. |
| bid-place-and-outbid | B-03, B-04 | User bids through the lot page UI and confirm dialog; the database shows them leading; the bid is in `/bids`; the rival outbids through the BFF; after a reload the user sees "outbid" and bids again through the UI. | Real for the bidder's half. The rival bid goes through `/api/bff/bids`, which is set-up, not the thing under test, so that is acceptable. As the PR says, the live update without reload, the in-app notice and the email stay manual. |
| sale-registration-approval | B-01, A-07 | The buyer agent's registration goes straight to `POST /api/bff/sales/:id/register`. Staff approve on the admin Registrations page UI. Status is read from the database. | **Skips the buyer UI.** B-01 says "from the sale page", and that UI exists (`SaleroomRegisterToBid` in the saleroom hero). The limit (A-07) and the reject path stay manual. The PR says so for the limit and reject, but not for the UI. |

## Findings

### Must fix

1. **The forged sign-out check in `account-sign-out.spec.ts` is vacuous**
   (`apps/account/e2e/account-sign-out.spec.ts`, step "a sign-out request from another origin is
   refused"). It uses the `request` fixture, which has its own empty cookie jar and does not share
   the page's sign-in. I confirmed this on the stack:
   - the page context held `lax-account-session` and the auth cookies;
   - the `request` fixture held no cookies;
   - its forged POST got 403, but even a same-origin POST without cookies changed nothing.

   So "changes nothing" would pass even if the origin check were removed. With `page.request` (the
   page's cookies) the forged POST also gets 403 and `/account` still opens. The assertion is
   correct, so only the client needs to change. The Bid twin (`bid-sign-in-out`) already does this.

2. **The fixme'd test does not reproduce the bug it names**
   (`account-two-step.spec.ts`, "signing out straight after turning two-step on ends the
   sign-in"). `enrolAuthenticator` always ends with `page.context().clearCookies()`, so the fixme'd
   test is already signed out before it reaches Sign out:
   - With the fixme removed, it times out on the hosted "Sign in to LAX Account" page.
   - It never reaches end-session.
   - When I removed the cookie clear as well, the bug does reproduce: Sign out lands on the sign-in
     service's "We couldn't verify that request" page and the sign-in is not ended.

   So the bug is real, but removing the fixme after a fix would still fail, for a different
   reason. There is also no issue for it (I searched the repo's issues and found none).

### Should fix

3. **Registration should go through the sale page** (`sale-registration-approval.spec.ts`). Drive
   the buyer's request through the saleroom "Register to bid" form, which is the B-01 entry point,
   instead of a direct BFF POST. At minimum, rename the step and add a line to the doc comment
   that the buyer UI stays manual.

4. **The plan and the specs disagree** (`docs/design/bid-auth-e2e-test-plan.md`).
   - Section 6.3 names `apps/account/e2e/two-step-backup-codes.spec.ts` for X-05 and R-AA1, but
     the PR adds `account-two-step.spec.ts`.
   - The Coverage cells still say "Gap" for I-11, X-05, X-11, B-01, B-03 and B-04.
   - The automation map has no rows for the new specs.

   Until the plan is updated, a tester following it will run these rows by hand.

### Nits

5. **`test-lot.ts` hides cleanup failures**: `apps/web/e2e/helpers/test-lot.ts` is a copy of the
   private `withTestLot` in `bid-live-two-bidders.spec.ts`. The copy drops that one's cleanup
   reporting and swallows errors with `.catch(() => undefined)`.
   - If a lot is ever left behind, the next run fails on the `(sale_id, lot_number)` unique index
     (lot number 9998), with no clue why.
   - Log cleanup errors as the original does.
   - Ideally make `bid-live-two-bidders` use the shared helper (lot number 9999), so there is one
     copy.
6. **Fragile phrase selector**: `account-deletion.spec.ts` reads the phrase through the CSS class
   selector `label span.font-semibold`. Prefer a role, label or test id.
7. **Wrong-code edge case**: in `account-two-step.spec.ts` the wrong code (`000000` or `000001`)
   is checked only against the current window. If the server accepts the windows either side, the
   chance it is valid there is about 1 in 300,000. That is negligible, but checking steps −1, 0
   and +1 removes it.

## Exact fixes

1. In `apps/account/e2e/account-sign-out.spec.ts`:
   - Drop `request` from the test's fixtures.
   - Send the forged POST with the page's cookies:
     `const forged = await page.request.post("/api/auth/logout", { headers: { origin: "https://evil.example" }, failOnStatusCode: false, maxRedirects: 0 });`
   - Keep `expect(forged.status()).toBe(403)` and the `/account` check after it.
2. In `apps/account/e2e/account-two-step.spec.ts`:
   - Give `enrolAuthenticator` an option, for example
     `enrolAuthenticator(page, person, { forgetBrowser = true } = {})`, and only call
     `clearCookies()` when it is true.
   - Call it with `{ forgetBrowser: false }` in the fixme'd test.
   - Open an issue for "Sign out from LAX Account right after turning on two-step ends on 'We
     couldn't verify that request' and the sign-in is not ended". Keep the symptom-only wording.
   - Put the issue number in the `test.fixme` message and the comment.
3. In `apps/web/e2e/sale-registration-approval.spec.ts`, do one of:
   - submit the buyer's registration through the saleroom "Register to bid" form on
     `/sales/<slug>/${seededHybridSaleId}` (as `orgBuyerAgent` acting for Northbank) and keep the
     database status assertions; or
   - say in the doc comment and the PR table that the buyer's UI step stays manual.
4. In `docs/design/bid-auth-e2e-test-plan.md`:
   - Section 6.3: replace `two-step-backup-codes.spec.ts` with `account-two-step.spec.ts`, or
     rename the spec to match the plan.
   - Add automation-map rows: `account-two-step` (I-11, I-12, X-05 partial, R-AA1 partial),
     `account-deletion` (X-11 partial), `account-sign-out` (X-02), `bid-sign-in-out` (I-04, I-07),
     `bid-place-and-outbid` (B-03, B-04, non-live halves) and `sale-registration-approval` (B-01
     partial), each `@journey`.
   - Update those rows' Coverage cells, and keep "Owner" for the halves that stay manual (live
     update, emails, limits and reject, regenerating or turning off backup codes, step-up).
5. In `apps/web/e2e/helpers/test-lot.ts`, replace the two `.catch(() => undefined)` cleanups with
   the error capture-and-log pattern from `bid-live-two-bidders.spec.ts`. Optionally switch that
   spec to the shared helper.

Fixes 1 and 2 are the blockers. Each is a few lines, and both specs already pass twice, so
re-running the two Account specs twice after the change is enough.

Verdict: FIX FIRST

## Fixes after review

Fixed on `e2e/p0-batch-2` (merged `origin/main` first, no conflicts; commit `a0f4c29a`).

| # | Finding | Fix |
| --- | --- | --- |
| 1 | Vacuous forged sign-out | `account-sign-out.spec.ts` now sends the forged POST with `page.request` (page cookies, `maxRedirects: 0`); `request` fixture dropped. Still expects 403 and `/account` still opens. |
| 2 | Fixme did not reproduce the bug | `enrolAuthenticator` takes `{ forgetBrowser = true }`; the fixme'd test passes `false`. Issue #1735 opened (symptom only) and cited in the `test.fixme` message and comment. With the fixme bypassed locally, the test now reaches Sign out and fails there (the bug), not at the sign-in page. |
| 3 | Registration via sale page | Took the doc option: doc comment and step name say the buyer's request goes to the BFF and the "Register to bid" form stays manual. |
| 4 | Plan out of date | Section 6.3 and R-AA1 now name `account-two-step.spec.ts`; automation-map rows added for all six specs (`@journey`); Coverage cells for I-04, I-07, I-11, I-12, X-02, X-05, X-11, B-01, B-03 and B-04 updated, with the manual halves kept as Owner. |
| 5 | `test-lot.ts` hid cleanup errors | Now uses the capture-and-log pattern from `bid-live-two-bidders.spec.ts`. That spec was not switched to the shared helper. |
| 6 | Fragile phrase selector | `account-deletion.spec.ts` reads the phrase from the label text, with no CSS class. |
| 7 | Wrong code edge case | The wrong code now differs from the codes of windows −1, 0 and +1. |

Checks, on a freshly seeded local stack (Account stack and Bid stack, as the workflows), `--retries=0`:

- Account specs (`account-two-step`, `account-deletion`, `account-sign-out`): pass twice in a row (fixme skipped).
- Web specs (`bid-sign-in-out`, `bid-place-and-outbid`, `sale-registration-approval`, plus `bid-live-two-bidders`): pass twice in a row. No lot 9998 left behind.
- `lint:e2e-tags`, `lint:e2e-portfolio`, `biome check` and `tsc` (account and web, via turbo): pass.

## Merge with main

Merged `origin/main` (`3bfb8bef`, after #1724 and #1725) into `e2e/p0-batch-2` with a normal
merge commit, `5edc061d`. No rebase.

- One conflict: `docs/design/bid-auth-e2e-test-plan.md`.
  - I-11 and I-12 keep this branch's Coverage cells (`account-two-step.spec.ts`).
  - I-13 keeps main's cell (`staff-two-step-required.spec.ts`, written).
  - "New specs to write" keeps main's three **written** rows (`staff-two-step-required`,
    `admin-staff-security-policy`, `org-roles-seller-money-guard`) and this branch's
    `account-two-step` row. The planned `two-step-backup-codes.spec.ts` row is dropped, as this
    branch already did (fix 4), because `account-two-step.spec.ts` replaces it.
- Main's specs, the `staff-policy-chromium` project, `test:e2e:staff-policy`, the
  `--grep-invert @staff-policy` change and the workflow step all merged cleanly and are kept. No
  #1733 spec matches the staff-policy project.
- After the merge:
  - `pnpm lint:e2e-tags` (tags and project routing) and `pnpm lint:e2e-portfolio` pass.
  - `tsc` passes for web and its dependencies through turbo.
  - `tsc` on `apps/account/e2e`, which the app's tsconfig leaves out, shows no errors in #1733
    files. The two errors it does show are in `signed-in-devices.spec.ts`, which #1733 does not
    touch.
  - `biome check` on the changed files passes.

## Final recheck

Scope: only the seven findings above and the "Fixes after review" table, at `72cf8db2`.

| # | Fix as claimed | Recheck |
| --- | --- | --- |
| 1 | Forged sign-out uses `page.request` | Confirmed. The `request` fixture is gone. The POST sends `origin: https://evil.example` with the page's cookies and `maxRedirects: 0`, expects 403, and checks that `/account` still opens. |
| 2 | Fixme reproduces the bug; issue opened | Confirmed. `enrolAuthenticator(page, person, { forgetBrowser = true })` only clears cookies when that is true, and the fixme'd test passes `false`. Issue #1735 is open, symptom only, and is cited in the `test.fixme` message and comment. |
| 3 | Registration: doc option | Confirmed. The doc comment and the step name say the request goes to the BFF and the "Register to bid" form stays manual. |
| 4 | Plan updated | Confirmed. Section 6.3 and R-AA1 name `account-two-step.spec.ts`. The automation map has rows for all six specs (`@journey`). Coverage for I-04, I-07, I-11, I-12, X-02, X-05, X-11, B-01, B-03 and B-04 is updated, with the manual halves kept as Owner. All of this survives the merge. |
| 5 | `test-lot.ts` reports cleanup errors | Confirmed. It captures the error, logs it next to the journey's own failure, and rethrows it. `bid-live-two-bidders` still has its own copy, which was optional. |
| 6 | Phrase selector | Confirmed. `account-deletion.spec.ts` uses `getByText` and `getByLabel` on `/^Type .* to confirm$/`, with no CSS class. |
| 7 | Wrong code avoids windows −1, 0 and +1 | Confirmed. It picks `000000` or `000001`, whichever is not valid in those windows. Its last fallback, `000002`, is not checked, but that only matters if both of the first two are valid, so the risk is negligible. |

**The fixes commit also added a file it should not have.** `a0f4c29a` committed
`apps/web/blob-report/report-384af9a.zip`, a blob report from a local Playwright run. It holds
the seeded test accounts' addresses and the shared local seed password, both already public in
the repo's workflows. Nothing else in it is sensitive, but it does not belong in the tree.
Removed in `67518a74`, and `blob-report/` is now in `.gitignore`.

Runs on freshly seeded local stacks, set up as the workflows do: Bid stack as
`e2e-stabilization.yml` (flags off) and Account stack as `account-e2e-pr.yml`. Each run used
`--retries=0`.

| Spec | Run 1 | Run 2 |
| --- | --- | --- |
| `apps/account/e2e/account-two-step.spec.ts` | pass (fixme skipped) | pass (fixme skipped) |
| `apps/account/e2e/account-deletion.spec.ts` | pass | pass |
| `apps/account/e2e/account-sign-out.spec.ts` | pass | pass |
| `apps/web/e2e/bid-sign-in-out.spec.ts` | pass | pass |
| `apps/web/e2e/bid-place-and-outbid.spec.ts` | pass | pass |
| `apps/web/e2e/sale-registration-approval.spec.ts` | pass | pass |

**One flake was found and fixed before those runs.** On the first attempt, `bid-sign-in-out`
failed on run 2 after the other two Bid specs:

- `page.goto("/")` inside `toPass` stalled. It has no navigation timeout, so `toPass` hit its
  20 s limit without ever retrying, even though the page underneath showed the person signed in.
- Run alone 5 times, the spec passed every time.
- Fixed in `72cf8db2`: each try now has an 8 s timeout and `toPass` allows 30 s. The table above
  is from the two runs in a row after that fix.

After both runs nothing was left behind: no `e2e-*@example.test` people and no lot 9998 or 9999.

Local note: the repo pins Playwright 1.55.1, and this machine only had a newer Chromium headless
shell, so the old build path was linked to it. Nothing in the repo changed for this.

Nothing remains from the listed findings.

Verdict: SHIP
