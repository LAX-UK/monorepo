# Review of PR #1719: unallocated dispute alert and payout hold; LAX Admin staff sign-in protection

- **PR head reviewed:** `95198b28` on `fix/disputes-and-staff-2fa-reset`, base `main` at `4f6c03e4`.
- **Audit reference:** P1-2 and P1-3 in `review-notes-audit-payments-staff:audit.md`.
- **Method:** I read the diff and every caller by hand. I ran the checks locally against a real Postgres 16 database, with all migrations applied. Each fix was reverted locally to show the tests catch it, then restored. Nothing was pushed to the PR branch.

## Summary

**P1-3 (staff 2FA reset and sign-in email change) is fixed correctly.**
- The new rule lives in the right layer: the API service, which is the only path that reaches Identity's reset and staff email-change endpoints.
- It covers all four service entry points: reset, change, cancel and the verified-ID record view.
- It matches the approved rule in `docs/runbooks/mfa-staff-reset.md`: resetting a staff account needs the Administrator staff role.
- Step-up and the audit-before-act order are unchanged.
- I proved against real Postgres that it closes the gap. The PR's own tests for it are mock-only, though.

**P1-2 (unallocated disputes) is only partly fixed.**
- The alert is right. It fires once per case, through the existing outbox and fan-out email, with the due date and a link, and carries no card or buyer data.
- The payout hold only covers payments that a payout run has not yet picked up.
- Two seller payout paths still pay out while a dispute waits for allocation:
  - a payout that is already scheduled but not yet transferred;
  - a private-sale deal, whose charge never matches a lot payment.
- The new email tells staff that no seller payout is released, which is not true in those two cases.

Static checks and typecheck are green. Every test failure I saw also fails on `main`.

## Findings

### 1. Payouts already scheduled but not yet transferred are not held

**Where**
- The hold is added only to `awaitingSettlement()` (`packages/persistence/src/repositories/drizzle-payout.repository.ts:159-186`). That predicate is used only when a payout run picks up payments that are on no payout yet.
- The run's resume step re-sends every payout still in `scheduled` with no transfer id (`packages/finance-runtime/src/payout/payout-bulk-transfer.ts:130-137`), found by `listScheduledPayoutsAwaitingTransfer` (`drizzle-payout.repository.ts:595-608`). Nothing checks disputes at that point, and nothing does in the Connect transfer step (`packages/finance-runtime/src/stripe/connect-transfer-initiation.service.ts`) either.

**Failure scenario**
1. A seller's payout is created and its transfer is kept as `scheduled`. This happens, for example, when their Connect account is not ready yet, or Stripe returns an error.
2. A dispute then arrives on a combined charge that includes one of that payout's payments. It becomes `needs_allocation`.
3. On the next run the resume step transfers the full payout while the case is still unallocated.

An allocated dispute is safe here, because it adds a negative line to the open payout. An unallocated one adds nothing.

**Fix**
- Under the payout lock in the transfer step, keep a payout `scheduled` while any of its lines' payments is a candidate of a case that is awaiting allocation. Use the same predicate as `isDisputeAwaitingAllocation`.
- Or apply the predicate in `listScheduledPayoutsAwaitingTransfer`, and also at the point where a run creates a payout and transfers it straight away.
- Add an integration test: a scheduled payout with a candidate payment of a `needs_allocation` case is not transferred, and is transferred once the case is allocated.

### 2. Disputes on private-sale charges hold nothing

**Where**
- Candidates come only from the lot `payment` table (`packages/persistence/src/repositories/drizzle-dispute-case.repository.ts:295-310`).
- A private-sale deal is paid through `private_sale_deal_payment`, which has its own Stripe charge and payment-intent ids. It is paid out by a separate path: `unsettledReleased()` and `insertSaleLine` in `packages/persistence/src/repositories/drizzle-private-sale-deal-payment.repository.ts:309-376`. That path never looks at `dispute_case`.

**Failure scenario**
1. A buyer disputes the card payment for a released private-sale deal.
2. The recorder finds no candidates, so the case is `needs_allocation` with a candidate count of 0. The new alert fires, which is correct.
3. The next payout run still adds the deal's sale line and pays the seller while the case is open.

This is the "charge that matches no invoice" case that P1-2 names. The PR's hold cannot cover it, because it works only through candidate rows.

**Fix**
- When a case is opened, also match the charge or payment intent against `private_sale_deal_payment`.
- Then either record the deal as a candidate, or add a `NOT EXISTS` against unallocated cases on the deal's charge to `unsettledReleased()`.
- Add an integration test for it.

### 3. The alert email says something that is not always true

**Where:** `packages/email/src/templates/dispute-opened-notice.tsx:25-26` says "No seller payout is released for the payments it may cover until it is allocated".

**Failure scenario:** given findings 1 and 2, finance may trust this line and not check payouts that are already scheduled, or private-sale deals.

**Fix:** keep the sentence only once findings 1 and 2 are fixed. Until then, soften it.

### 4. No P1-3 test runs against real Postgres, and no route test was added

**Where:** `admin-two-factor-reset.service.test.ts` and `admin-staff-email-change.service.test.ts` mock `listCurrent` and return `{ role: "shop_admin" }`. No test uses the real `DrizzleAdminUserReader.getById` (and its `staffRoles` field) or the real `DrizzleLaxAdminRolesRepository`.

**Failure scenario:** a change to how the role directory is filled, or to the known-role filter in `known()`, would quietly reopen P1-3 with every test still green.

**What I proved locally:** I wrote a scratch integration test and deleted it afterwards. It inserts a user who holds only a LAX Admin `shop_admin` assignment (through `shop_staff_role_assignment`, so the trigger-maintained directory is used). `getById` returns `role: "client"` for that user, as the audit described.
- With the fix, client services gets a 403 and Identity is not called, while an administrator succeeds.
- With the service reverted to `main`, the same test fails.

**Fix**
- Commit an integration test like that one, for both reset and email change.
- Add route-test cases that send a request for a LAX-Admin-only target through the real guard chain and expect a 403.

### 5. Missing registry consumer, and the worker dispatch is untested

**Registry:** `packages/types/src/domain-event-catalog/registry.ts` still has no entry for `dispute_case.needs_allocation`. Its sibling `payment.dispute_opened` declares `{ consumers: ["notification_fanout"] }` at line 705. The audit cited exactly this gap.

**Dispatch:** the new branch in `apps/worker/src/projectors/notification-fanout.ts:138-149` is not covered by any test. With that branch removed, all 50 fan-out tests still pass. The event would then be marked processed with no email sent, because it is still in `SUPPORTED_EVENT_TYPES`.

**Fix**
- Add the registry entry. It is a one-line change.
- Add a `processNotificationFanout` test that feeds in a `dispute_case.needs_allocation` row and expects an email to be queued.

## Nits

- **Repeated check:** `targetIsStaffAccount(...) && !hasStaffRole(...ADMINISTRATOR...)` appears four times, across `admin-staff-email-change.service.ts:90-95,118-123,177-182` and `admin-two-factor-reset.service.ts:55-60`. One shared `refuseUnlessAdminForStaffTarget(actor, target)` helper would keep the rule in one place, so the next entry point cannot get it wrong.
- **Redundant parameter:** `targetIsStaffAccount` takes both `target` and `targetUserId` (`staff-target.ts:9-14`). The id could come from one of them.
- **Future-dated roles treated differently:** LAX Admin roles that start in the future count as staff (`listCurrent` includes assignments not yet started). Bid staff roles that start in the future do not (`staffRolesInForceFor` uses roles in force now). This is harmless, but the two sides should match.
- **Unknown roles fail open:** `known()` in the LAX Admin role repository drops any role name Bid does not recognise yet. Such an account would read as a client. Treating any row in the directory as staff would fail closed.
- **Recipients differ from the allocated path:** the new alert goes to `FINANCE_ACCESS` recipients (`dispute-fanout.ts:138`), while the allocated-dispute alert goes to every ops recipient. That is a reasonable choice, but the PR description should say it.
- **Misleading wording for combined charges:** for a combined charge, the email's `entityName` reads "a payment that matches no single invoice" (`dispute-fanout.ts:129`). Using the candidate count to pick the wording ("a combined payment" when there are candidates) would be clearer.
- **Identity-side rule still missing:** enforcing the rule in Identity's `/identity/subjects/:id/two-factor/reset` stays a follow-up, as the PR says. Today that route is reachable only with machine credentials, so this is defence in depth, not an open hole.

## Checked and correct

- **One alert per dispute:** `dispute_case.needs_allocation` is published only in `open()` when the case is first inserted (`dispute-case-recorder.ts:172-175`). It is never published on refresh or update. Idempotency keys are per event and recipient (`dispute-opened-notice:{eventId}:ops:{id}`), with a mailbox fallback when no staff recipients are configured. The payload adds only `dueBy`, which is on the PII allowlist, and carries no card or buyer fields.
- **Hold predicate:** it matches the domain's `isDisputeAwaitingAllocation`: `needs_allocation` and not in `DISPUTE_STATUSES_WITHOUT_LOSS`.
  - It is applied to all three users of `awaitingSettlement()`: `lockPendingPayments`, the pending-payment list, and `listLegalEntityIdsWithUnlinkedCapturedPayments`.
  - The lot transition guard already treats candidates of open cases as disputed.
- **Hold test:** the new integration test fails with the repository change reverted (`expected [ …(2) ] to deeply equal [ Array(1) ]`) and passes with it.
- **Admin link:** the `/admin/disputes/[id]` route-table entry and link builder point at an existing page (`apps/web/src/app/admin/(finance)/disputes/[id]/page.tsx`), and `lint:admin-capability-drift` passes.
- **Service tests:** the 2FA and email-change service tests fail with the services reverted (4 failures) and pass with the fix.
- **P1-3 coverage:** every API entry point is covered. The services are reached only through `two-factor-reset.routes.ts` and `staff-email-change.routes.ts`, wired in `routes/admin.ts:168-169`. The web server action (`apps/web/src/lib/actions/admin/admin-users.ts`) calls those routes. Nothing in `apps/worker`, `apps/shop-api` or `apps/shop-admin` calls the Identity reset or email-change endpoints. All three POST routes stay in the step-up registry (`middleware/dangerous-staff-actions.ts:153-160`). The staff-target check runs before the audit publish and the Identity call.
- **Staff detection:** it covers the Bid profile role, any Bid staff role in force, and any LAX Admin assignment. LAX Admin assignments come from `lax_staff_role_directory`, which is filled from `shop_staff_role_assignment` by trigger, with existing `shop_staff_member` rows backfilled by migration 0248.
- **No regression for administrators:** administrators can still reset and change staff accounts, and support can still act on real clients (both shown in tests).

## Commands run

All commands were run on the PR head unless noted, with `DATABASE_URL` pointing at a local Postgres 16 database.

- **Install and build:** `pnpm install --frozen-lockfile`; `pnpm turbo run build --filter=@auction/db...`; `pnpm --filter @auction/db db:migrate`.
- **Typecheck:** `pnpm turbo run typecheck` for api, worker, persistence, types, email and web: passed.
- **Biome:** `pnpm exec biome ci .`: passed. Its 3 warnings are in files this PR does not touch.
- **Lint guards:** all 24 `pnpm lint:*` scripts, including `lint:e2e-tags`, `lint:deps`, `lint:layers` and `lint:test-mocks`: all passed.
- **Other static checks from `ci.yml`:** `lint-queue-registry`, `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-exit-criteria`, `verify-reusable-workflow-permissions`, `ci:orphan-scripts-report`, `identity-lockfile` test, `check-route-dip-coverage`: all passed.
- **Test suites:** `npx vitest run --maxWorkers=2`, integration tests included, in each package:

  | Package | Passed | Failed |
  |---|---|---|
  | types | 340 | 0 |
  | email | 263 | 0 |
  | persistence | 1179 | 2 |
  | worker | 2616 | 8 |
  | api | 8096 | 1 |

- **Failures on `main`:** all 11 failures fail the same way with `main`'s code:
  - persistence: consignment agreement versions, staff seller proceeds reader;
  - worker: Books refunds and payout-bills integration tests;
  - api: `record-signed-agreement.integration.test.ts`.

  The PR description lists the first ten. The api one is not mentioned there.
- **Revert proofs (local only, restored afterwards):**
  - payout repository reverted: the hold integration test fails;
  - both admin services reverted: 4 service tests fail;
  - two-factor reset service reverted: the scratch real-Postgres LAX-Admin-only test fails;
  - fan-out dispatch reverted: no test fails (finding 5).

Verdict: FIX FIRST

## Fixes after review

Fix commits on `fix/disputes-and-staff-2fa-reset`: `0ed8dad2` (the fixes and their tests), `e6de286b` and `87d540c1` (test fakes and types kept in step). The branch was merged with `origin/main` first (`4ba5e582`, no rebase). Each new test was run with its fix reverted, and failed.

| # | Finding | Fix | Evidence |
|---|---|---|---|
| 1 | Scheduled payouts not held | The transfer step, under the payout lock, keeps a payout `scheduled` and asks Stripe for nothing while any sale line is in a dispute awaiting allocation (new `hasLineInUnallocatedDispute`, same predicate as `isDisputeAwaitingAllocation`). I put it in the transfer step rather than in `listScheduledPayoutsAwaitingTransfer`: it is the one choke point, so the resume step, a payout made and sent in the same run, and staff retries are all covered, and the check reads under the lock. The bulk run reports it as `transfer_skipped`. | `apps/api/.../payout-dispute-hold.integration.test.ts` (real Postgres: held with zero Stripe calls, then goes on once allocated) and the repository test in `drizzle-payout.dispute-hold.integration.test.ts`. With the check removed, the held case fails. |
| 2 | Private-sale charges hold nothing | Chosen option: no candidate rows; match the deal's `private_sale_deal_payment` charge or payment intent against unallocated cases. Applied in `unsettledReleased()` (deal not offered to a run) and in the payout-level hold (a payout already carrying the deal's line). | New case in `drizzle-private-sale-deal-payment.repository.integration.test.ts` (charge match, payment-intent match, release on no-loss close and on allocation). With the `NOT EXISTS` removed it fails. |
| 3 | Email overstated | With 1 and 2 fixed the sentence is true, so it stays. The entity name now follows the candidate count. | Worker test below. |
| 4 | No real-Postgres or route tests for P1-3 | `staff-target.integration.test.ts` uses the real user reader and real role directory for reset, change, cancel and record view (client services refused with Identity and audit untouched; administrator succeeds; ended assignment and plain client still allowed). Route tests drive the real services through the real guards. | Integration test fails with the fail-closed query reverted (unknown role case). Route tests added in both `*.routes.test.ts`. |
| 5 | Registry consumer and dispatch untested | Registry entry added. New `notification-fanout.dispute-needs-allocation.test.ts` feeds a `dispute_case.needs_allocation` row through `processNotificationFanout`. | With the dispatch branch disabled both tests fail; with the registry entry removed `catalog.test.ts` fails. |

Nits:
- Repeated check: one helper `refuseUnlessAdminForStaffTarget` now serves all four entry points.
- Redundant parameter: `targetIsStaffAccount` takes only the target (its id).
- Future-dated roles: I kept counting a LAX Admin role that has not started, and documented it as deliberate fail-closed behaviour, rather than loosening it to match Bid's in-force reading.
- Unknown roles: new `holdsAnyCurrent` on the role reader counts any directory row not ended, so an unknown role name reads as staff.
- Recipients: the finance-only alert is stated in the PR description.
- Wording: "a combined payment" when the charge has candidates.
- Identity-side rule: still a follow-up, unchanged.

Checks on the final head: `tsc` (all 88 turbo tasks), `biome ci` (3 existing warnings in untouched files), all 24 `lint:*` guards including `lint:e2e-tags`, and the CI static scripts. Suites with `--maxWorkers=2`: types 341, email 263, finance-runtime 261 (4 skipped), persistence 1180 passed, worker 2618 passed, api 8106 passed, plus 381 re-run after the last fake fix. Remaining failures are the same ones that fail on `main`: persistence 2 (consignment agreement versions, staff seller proceeds reader), worker 8 (Books refunds and payout bills), api 1 (`record-signed-agreement.integration.test.ts`).

## Final recheck (head 87d540c1)

An independent recheck of `87d540c1` on `fix/disputes-and-staff-2fa-reset`. The branch merges cleanly with the current `origin/main` (`e5ce9cd5`, 2 commits ahead of the branch, no conflicts), so no merge was made and nothing was pushed to the PR branch. I ran everything against a fresh local Postgres 16 database with all migrations applied.

### Each finding, with its fix reverted locally (none of these reverts was pushed)

| # | Fix removed | Result |
|---|---|---|
| 1 | The `hasLineInUnallocatedDispute` check in the transfer step (`connect-transfer-initiation.service.ts`), with `finance-runtime` rebuilt, because the api tests read its `dist` | `payout-dispute-hold.integration.test.ts`: 1 of 2 fails. Restored: 2 of 2 pass. |
| 2 | The `NOT dealInUnallocatedDispute` in `unsettledReleased()` | `drizzle-private-sale-deal-payment.repository.integration.test.ts`: 1 fails |
| 2 | The deal clause of the payout-level hold in `hasLineInUnallocatedDispute` | The same private-sale test fails. The lot-only `drizzle-payout.dispute-hold` test does not cover this clause, but the private-sale test does. |
| 3 | (wording only) | The template and fan-out tests pass. The entity name follows the candidate count. |
| 4 | `targetIsStaffAccount` without the LAX Admin directory lookup | 6 tests fail across 5 files: service, real-Postgres integration and route tests |
| 4 | `holdsAnyCurrent` changed to filter by known role, as the old fail-open behaviour did, with `persistence` rebuilt | `staff-target.integration.test.ts`: the unknown-role case fails |
| 5 | The fan-out dispatch branch for `dispute_case.needs_allocation` | `notification-fanout.dispute-needs-allocation.test.ts`: 2 of 2 fail |
| 5 | The registry entry | `catalog.test.ts`: 1 fails |

All five findings are fixed. Each fix has a test that fails without it.

### Code read

- The transfer-step check runs on the repository bound to the payout lock's transaction, before any call to Stripe. The resume step, a payout made and sent in the same run, and the staff retry all go through this step.
- A held bulk transfer is reported as `transfer_skipped`. A staff retry of a failed payout returns `dispute_awaiting_allocation`, and the payout stays `failed`.
- The SQL uses the same predicate as `isDisputeAwaitingAllocation`: `needs_allocation` and a status not in `DISPUTE_STATUSES_WITHOUT_LOSS`. A null charge id can never match.
- P1-3: a single helper, `refuseUnlessAdminForStaffTarget`, runs before both the audit publish and the Identity call at all four entry points. `holdsAnyCurrent` fails closed for role names it does not know and for roles that start later.

### Checks on this head

- **Typecheck:** `pnpm turbo run typecheck` passed.
- **Biome:** `pnpm exec biome ci .` passed.
- **Lint guards:** all 24 `pnpm lint:*` scripts passed, including `lint:e2e-tags`, `lint:deps`, `lint:layers` and `lint:test-mocks`.
- **Other static checks:** `lint-queue-registry`, `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-boundary`, `ci:identity-extractability`, `ci:identity-exit-criteria` and `ci:orphan-scripts-report` all passed. The `ci.yml` scripts test list passed (170 passed, 0 failed).
- **`ci:auth-terraform-env`:** it fails locally only because it needs the Terraform config that CI checks out separately. CI runs it only in the terraform workflows, and its unit test is in the list above and passed.
- **Suites:** run with `--maxWorkers=2`, integration tests included:

  | Package | Passed | Failed | Skipped |
  |---|---|---|---|
  | types | 341 | 0 | 0 |
  | email | 263 | 0 | 0 |
  | finance-runtime | 261 | 0 | 4 |
  | persistence | 1180 | 2 | 19 |
  | worker | 2618 | 8 | 571 |
  | api | 8109 | 1 | 1 |

- **Failures:** all 11 are the known ones. I ran them again on a clean worktree of the current `origin/main`, and they fail there the same way:
  - persistence: consignment agreement versions, staff seller proceeds reader;
  - worker: Books refunds (7) and payout bills (1);
  - api: `record-signed-agreement.integration.test.ts`.

  There are no regressions.

### Follow-ups (not blocking)

- **No way to release a disputed private-sale deal:** a dispute on a private-sale charge is held correctly, but finance cannot allocate it to the deal. `decideDisputeAllocation` accepts only lot `payment` invoices, so a case with no candidates can only be allocated against an unrelated lot invoice. If such a case ends in a loss, the deal stays held, along with any payout that carries its line and the seller's other lines on that payout. No staff action releases it except an allocation that would be wrong. This errs on the safe side, since money is held rather than paid, but finance needs a way to settle a private-sale dispute against its deal. Until then, the email's "until it is allocated" overstates what staff can do for such a case.
- **Retry error message:** the failed-payout retry returns the new `dispute_awaiting_allocation` reason. Check that the admin UI shows a clear message for it, not a generic failure.
- **Identity-side rule:** enforcing the rule inside Identity is still a follow-up, as the PR says.

Verdict: SHIP
