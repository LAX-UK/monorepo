# Review: PR #1720, staff-only payment actions and payout onboarding links

- **PR head:** `86a543bd` (2 commits on `main` at `4f6c03e4`). Reviewed 2026-11-24.
- **Addresses:** `review-notes-audit-payments-staff:audit.md` P0-1 and P1-1.

## Summary

The core of P0-1 is fixed in the right layer, and the fix covers every path I could find:
- `POST /payments/:id/capture` and `/refund` now need `finance.platform.write`. The seller-side membership branch is gone from the route guard and from both services, so the service refuses a seller member even if a future route forgets the guard.
- Every other caller reaches these services through the same two routes. That includes the web admin server actions and the work-item actions, which call `/payments/:id/*`, and the `/admin/payments/*` finance routes, which were already staff-only.
- Manual capture now also runs the compliance-hold check that release already ran.
- P1-1's capability gap is fixed: onboarding link and sync need `payout.process` (finance or administrator), so read-only, saleroom clerk, fulfilment and client services are refused.

Two of the stated goals are not fully met:
1. "A manual mark-paid without money never pays out" is still false for an invoice inside an open "Pay several" group.
2. The onboarding link has no step-up and no audit entry. The audit's P1-1 fix asked for both.

One new service test also passes without the fix.

## Findings

### 1. A no-money capture inside an open payment group is still paid out (important)

- **Where:** `packages/persistence/src/repositories/drizzle-payout.repository.ts:164` (`OR "payment"."payment_group_id" IS NOT NULL`), with `apps/api/src/services/payment/payment-admin-ops.ts:75-150`.
- **Why:** `payment_group_id` is written when the buyer *starts* a "Pay several" checkout (`drizzle-payment-group.repository.ts:100-110`, the group is `open` and the invoices are still `pending`). It is not proof that money arrived.
- **Failure scenario:**
  - A buyer starts a group checkout and never pays.
  - A finance staffer marks one of the group's invoices paid. `markCapturedByAdmin` does not check the group, and the invoice has no PaymentIntent of its own, so it is captured as `admin_manual` with no charge.
  - The payout predicate accepts it through the group clause, and the weekly run pays the seller.
- **Proof:** a scratch integration test against real Postgres (deleted, not committed) inserted a captured payment with no charge and no PaymentIntent, attached to a group with status `open`. `findUnlinkedCapturedPayments` returned it.
- **The group clause is not needed:** a group settlement always captures each member with the group's PaymentIntent (`payment-group-settlement.service.ts:93-100`, `paymentIntentId: string`), so the `stripe_payment_intent_id IS NOT NULL` clause already covers real group payments.
- **Fix:**
  - Drop the `payment_group_id` clause. If you keep it, require `EXISTS (SELECT 1 FROM payment_group g WHERE g.id = payment.payment_group_id AND g.status = 'paid')`.
  - Have `markCapturedByAdmin` refuse (409) a payment that belongs to a group, because the group owns the money.
  - Extend `drizzle-payout.unsettled-capture.integration.test.ts` with an open-group case.

### 2. Onboarding link and sync have no step-up and no audit entry (important)

- **Where:**
  - `apps/api/src/routes/admin-stripe-connect.routes.ts:24-64`. Only the capability changed.
  - `apps/api/src/services/admin/admin-stripe-connect-application.service.ts:14-20` still only passes calls through.
  - `apps/api/src/middleware/dangerous-staff-actions.ts` has no entry for either path.
- **Failure scenario:**
  - A finance staffer's session is left open, or is taken over within its lifetime.
  - That session can create a hosted onboarding link for any seller's platform-controlled payout account with no recent re-authentication.
  - Nothing records who created the link or for which organisation. This breaks the goal that every finance action has an audit entry.
- **Fix:**
  - Register both paths in the step-up registry and mount the staff step-up guard. The drift test will then enforce it.
  - Publish an audit or domain event with `actorUserId`, the legal entity id and the action, in the application service before returning the URL. Never log the URL itself.
  - Add a route test for both.

### 3. The service-level refund test passes without the fix (test gap)

- **Where:** `apps/api/src/services/payment/payment-admin-ops.staff-only.test.ts:41-47`, using the `pending` fixture at `:6-15`.
- **Failure scenario:** I restored `payment-refund-ops.ts` from `main`, with the seller-member branch back. The test "does not let the seller's own organisation refund" still passed. A `pending` payment cannot be refunded on any path, so the test never reaches the authorisation decision it claims to check. A regression that put the seller branch back in `refundPayment` would go unnoticed at the service layer. The route test does still catch a regression at the route.
- **Fix:**
  - Use a `captured` fixture with a charge for the refund case, so that on `main` the seller member reaches `createRefund`.
  - Assert `findById` is not called, as the capture test already does.
  - Check that it fails with `payment-refund-ops.ts` reverted.

## Nits

- `packages/types/src/admin-access.ts:232-235`: the doc comment still says "The API route additionally lets a seller entity's own finance members act on their own payments". That is now false, and is the opposite of the fix.
- `payment-admin-ops.ts:81` and `payment-refund-ops.ts:29`: `_actingLegalEntityId` is kept as an ignored positional parameter. Removing it from `IPaymentAdminService` and from the two route call sites would be cleaner. Callers could otherwise believe it still scopes anything.
- The fixture in `payment-admin-ops.staff-only.test.ts:6` is named `unpaid` but carries `stripeChargeId: "ch_1"`. The P0-1 scenario is an invoice with no charge, so the fixture should have `stripeChargeId: null`.
- `admin-stripe-connect.routes.test.ts`: the "no staff role" case checks only the link route, not sync.
- **Product follow-up:**
  - With the new predicate, an invoice finance legitimately marks paid for money received outside Stripe is never paid out. No queue or alert surfaces this.
  - Finance needs a documented route for these sales, such as "settled outside LAX", or a work item.
  - This is intended by the audit, but should be written down before launch.

## Checked and correct

- **Route guard:** `requirePlatformFinanceWrite` is `createRequireCapability("finance.platform.write")`. Clients never hold it (`effectiveCapabilities` gives clients a fixed set). An organisation membership no longer matters. `requireStaffRefundStepUp` therefore always applies to anyone who gets past the guard, because only `staff` can hold the capability.
- **Services:** both `markCapturedByAdmin` and `refundPayment` check `finance.platform.write` before any read (defence in depth). The seller branch is removed from both.
- **Every caller:**
  - Web `adminCapturePayment*`, `adminRefundPayment*` and the work-item `capture` and `refund` all call `/payments/:id/capture|refund` and check `PAYMENT_WRITE_ACCESS` client-side first.
  - `/admin/payments/*` (capture-and-process, refund-buyer, blocked-capture, manual review) and payment-group delivery refund were already `finance.platform.write`, with step-up and idempotency.
  - No worker job calls these services. The late-payment recorder and the group settlement capture only with Stripe ids.
- **Regressions for staff:**
  - `PAYMENT_WRITE_ACCESS` is now `finance.platform.write`.
  - Finance and administrator both hold it, and no staff role held `finance.entity.write` without `finance.platform.write`, so no staff role loses access.
  - `requirePayoutProcess` is held by finance and administrator.
  - The web onboarding action is unaffected for them.
- **Compliance hold on manual capture:** `complianceReleaseHold` is a straight extraction, and release behaviour is unchanged.
- **Payout predicate:** the same SQL feeds `findUnlinkedCapturedPayments`, `lockPendingPayments` and `listLegalEntityIdsWithUnlinkedCapturedPayments`, so the run, the lock and the seller list stay consistent. Real webhook, late-payment, group and blocked-capture captures all record a charge or a PaymentIntent. Apart from Finding 1, a manual capture with no PaymentIntent is excluded.
- **Audit of capture and refund:**
  - `payment.captured` (`payment-capture.service.ts:157-170`) carries the actor.
  - `payment.refunded` (`refund-execution.ts:206-208`) carries the actor and the staff reason.
- **Fixture changes:** giving captured fixtures a charge matches production data. No assertion was loosened.
- **New tests that fail without the fix** (source restored from `main` locally, never pushed):
  - `payments.security.test.ts`: 6 new cases fail.
  - `admin-stripe-connect.routes.test.ts`: 4 refusal cases fail.
  - `payment-admin-ops.staff-only.test.ts`: the two mark-paid cases and the compliance-hold case fail, but the refund case passes (Finding 3).
  - `drizzle-payout.unsettled-capture.integration.test.ts` (real Postgres) fails.

## Commands run

```sh
git config --global user.name mahmoudamrspace && git config --global user.email mahmoudamr.space@gmail.com
git fetch origin review-notes-audit-payments-staff main
git show origin/review-notes-audit-payments-staff:audit.md      # P0-1, P1-1 and repro notes
git fetch origin pull/1720/head:pr1720 && git checkout pr1720   # 86a543bd
pnpm install --frozen-lockfile
service postgresql start; pnpm db:migrate; DATABASE_URL_OWNER=... pnpm --filter @auction/db db:roles
pnpm turbo run build --filter='@auction/api^...' --filter='@auction/persistence...' --filter='@auction/web^...'
pnpm turbo run typecheck                       # 88/88 OK
pnpm exec biome check .                        # OK (3 pre-existing warnings, none in PR files)
pnpm lint:ui-guardrails lint:client-boundary lint:admin-capability-drift lint:deps lint:layers \
  lint:web-guardrails lint:web-hop-links lint:lib-admin-boundaries lint:staff-legacy-shell \
  lint:bid-public-kit lint:web-barrel-imports lint:datetime lint:staff-route-composition \
  lint:z-schema-transform lint:e2e-portfolio lint:e2e-tags lint:test-mocks lint:client-copy \
  lint:brand-name lint:seller-commission lint:compositor lint:route-js-budget \
  lint:staff-list-template lint:legal-names ci:shop-architecture ci:seo-migration \
  ci:docker-patches ci:identity-boundary ci:identity-extractability ci:identity-exit-criteria
node scripts/lint-queue-registry.mjs           # all OK
(apps/api) vitest run --maxWorkers=2 src/routes/payments src/routes/admin-stripe-connect \
  src/routes/admin-action-rules src/routes/admin-route-guards src/routes/admin-step-up src/middleware \
  src/services/payment src/services/payout src/services/seller-proceeds src/services/payment-group \
  src/services/admin                           # 146 files, 1679 tests passed (with DB roles applied)
(packages/persistence) vitest run --maxWorkers=2 drizzle-payout drizzle-buyer-default \
  drizzle-staff-seller-proceeds drizzle-payment # 19 files, 85 passed (integration, real Postgres)
(packages/types) vitest run                    # 340 passed
(apps/web) vitest run src/lib/actions/admin src/lib/admin/finance src/lib/actions/admin-stripe-connect  # 348 passed
(apps/worker) vitest run                       # 2622 passed, 571 skipped
(packages/finance-runtime) vitest run          # 261 passed, 4 skipped
# Revert proofs (local only, restored with git checkout pr1720 -- .):
#  services + repository + stripe-connect route from main -> 7 unit fails, 1 integration fail;
#  refund service case still passes (Finding 3)
#  payments.ts + require-capability.ts + admin-access.ts from main -> 6 route fails
# Scratch integration test (deleted): open-group captured payment with no money is listed for payout (Finding 1)
```

Verdict: FIX FIRST

## Fixes after review

Fix commit: `a17fb445a` on `fix/payments-staff-only` (after merging `origin/main`, no rebase). Every finding was fixed as proposed.

### Finding 1: no-money capture inside an open payment group
- **Fix:** removed the `payment_group_id IS NOT NULL` clause from the payout predicate (`drizzle-payout.repository.ts`). Real group payments are still selected because group settlement captures each member with the group's payment intent. `markCapturedByAdmin` now refuses (409) a payment that belongs to a group.
- **Tests:** `drizzle-payout.unsettled-capture.integration.test.ts` (real Postgres) now has an open-group payment with no charge or intent (must be excluded from find, lock and the seller list) and a group payment with an intent (must be included). With the repository change stashed it fails ("expected list to not include" the open-group payment). The service test "refuses (409) an invoice that belongs to a payment group" fails with the group check disabled.

### Finding 2: no step-up and no audit on onboarding link and sync
- **Fix:** both paths added to the step-up registry (`dangerous-staff-actions.ts`, enforced by the `/admin` gate, so the drift test covers them). `AdminStripeConnectApplicationService` now takes the actor and an event sink and publishes `legal_entity.stripe_connect_onboarding_link_created` / `legal_entity.stripe_connect_sync_requested` (actor, legal entity id) before calling Stripe; if the audit write fails Stripe is not called. The URL is never put in the event.
- **Tests:** new `admin-stripe-connect-application.service.test.ts` (audit before Stripe, no URL, no Stripe call on audit failure); a route test through the real gate refusing a stale sign-in on both routes, which fails with the registry entries removed; `admin-misc.routes.test.ts` updated for the actor argument and a session id.

### Finding 3: service refund test passed without the fix
- **Fix:** the refund case now uses a `captured` fixture with a charge, runs for a client and for read-only staff, and asserts `createRefund` and `findById` are not called.
- **Evidence:** with the capability check in `refundPayment` disabled, both new refund cases fail (they passed before). The old `payment.service.test.ts` "different seller legal entity" refund test, which no longer tested anything real, now asserts a read-only staff member is refused before any read.

### Nits
- `admin-access.ts` doc comment corrected (Bid staff only).
- `_actingLegalEntityId` removed from `markCapturedByAdmin` and `refundPayment`, the interface, `PaymentService` and both route call sites; tests updated, and the route test asserts the acting entity is no longer forwarded.
- The `unpaid` fixture now has `stripeChargeId: null`; a separate `paid` fixture carries the charge.
- The "no staff role" connect route test now checks sync too, and the allowed case checks the actor is passed on both routes.
- Product follow-up (invoices paid outside Stripe are never paid out, with no queue or alert) is not a code change; recorded in the PR body for a decision before launch.

### Commands run
```sh
git merge origin/main                           # no conflicts
pnpm install --frozen-lockfile; local Postgres + pnpm db:migrate + db:roles
pnpm turbo run build --filter='@auction/api^...' --filter='@auction/persistence...' --filter='@auction/web^...'
pnpm turbo run typecheck                        # 88/88 OK
pnpm exec biome check .                         # OK (3 pre-existing warnings)
# all 30 lint:* / ci:* guards from the review list incl. lint:e2e-tags: OK; lint-queue-registry: OK
(apps/api) vitest run --maxWorkers=2 src/routes src/middleware src/services src/integration   # all pass
(packages/persistence) vitest run --maxWorkers=2 drizzle-payout drizzle-buyer-default drizzle-staff-seller-proceeds drizzle-payment  # 19 files, 85 passed (real Postgres)
(packages/types) vitest run                     # 340 passed
(apps/web) vitest run src/lib/actions/admin src/lib/admin/finance src/lib/actions/admin-stripe-connect  # 348 passed
```

## Final recheck (head 034924a3)

Rechecked 2026-11-24 at `034924a3`. That is `a17fb445` plus a merge of `origin/main` (2 new commits, no conflicts, none touching payment, payout, Connect or access code), pushed normally to `fix/payments-staff-only`.

### Review findings: all fixed, each proven by a test that fails without the fix
Each revert was local only and was restored with `git checkout -- .`. None was pushed.
- **Finding 1 (open-group capture paid out):**
  - With the `payment_group_id IS NOT NULL` clause put back in `awaitingSettlement()`, the real-Postgres test `drizzle-payout.unsettled-capture.integration.test.ts` fails ("expected [...] to not include" the open-group payment).
  - With the group check in `markCapturedByAdmin` disabled, "refuses (409) an invoice that belongs to a payment group" fails.
  - I confirmed that `PaymentGroupSettlementService.settle` is the only path that captures group members, and that it always passes the group's payment intent. Real group payments therefore stay payable, and the integration test's "group payment with an intent" case covers this.
- **Finding 2 (onboarding link and sync with no step-up and no audit):**
  - With both registry entries removed, "refuses a stale sign-in on the onboarding link and on sync" fails. That test runs through the real `/admin` gate.
  - With the audit write turned into a no-op, all 3 `admin-stripe-connect-application.service.test.ts` cases fail. They cover audit before Stripe, no URL in the event, and no Stripe call when the audit write fails.
- **Finding 3 (refund test passed without the fix):** with the capability check in `refundPayment` disabled, 3 tests now fail. These are the two staff-only refund cases (client and staff) and the `payment.service.test.ts` refusal case.
- **Nits:** all done. The doc comment is corrected, `_actingLegalEntityId` is removed end to end, the `unpaid` fixture has no charge, and sync is covered by the no-staff-role case. The product follow-up is written in the PR body.

### Remaining items

1. **The web admin Connect actions do not handle the new step-up refusal (functional, must fix).**
   - **Where:** `apps/web/src/lib/actions/admin-stripe-connect.actions.ts` and `apps/web/src/components/admin/admin-stripe-connect-actions.tsx`.
   - **What happens:** both API routes now return 403 `step_up_required` once the staff sign-in is older than `STAFF_STEP_UP_MAX_AGE_SECONDS` (15 minutes). Neither action recognises that code. The finance staffer only sees "That did not work" with the raw message, and is not sent to re-authenticate. In practice "Copy onboarding link" and "Sync now" fail on most uses, and the only workaround is to sign out and back in.
   - **Why it must be fixed:** the repo's own contract (`new-dangerous-routes.step-up.test.ts`) is that every web action behind a registered dangerous route hands `step_up_required` to the page. Security is unaffected because the action fails closed.
   - **Fix:**
     - Detect the step-up refusal in both actions and return `stepUpRequiredFailure()` or call `redirectToStaffReauth(...)`, following `admin-manual-review.ts`.
     - Let the component follow it.
     - Add both actions to `new-dangerous-routes.step-up.test.ts`.
2. **The two new audit event types are not in the domain event catalogue (minor).**
   - **Where:** `legal_entity.stripe_connect_onboarding_link_created` and `legal_entity.stripe_connect_sync_requested` are not in `packages/types/src/domain-event-catalog/registry.ts` (`ALL_LIVE_DOMAIN_EVENT_TYPES`), and they have no label in `apps/web/src/lib/admin/domain-event-labels.ts`.
   - **Effect:** the rows are written and fall into the finance or legal-entity view by prefix. However, the audit log's action filter does not offer them, and they show as raw type strings. No runtime validation rejects them, so this is not a blocker.
   - **Fix:** register both types and add labels. The existing label and catalogue tests then cover them.
3. **The web pre-check is weaker than the API (nit).** Both actions still pre-check `LEGAL_ENTITY_BROWSE_ACCESS`, while the API now needs `payout.process`. Read-only staff see the buttons and get a 403 from the API. Use `PAYOUT_PROCESS_ACCESS` and hide the buttons without it.

### Commands run
```sh
git fetch origin main review-notes-pr1720-review fix/payments-staff-only
git checkout -B fix/payments-staff-only origin/fix/payments-staff-only   # a17fb445
git merge origin/main   # clean; pushed as 034924a3 (normal push)
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/api^...' --filter='@auction/persistence...' --filter='@auction/web^...' --filter='@auction/db...'
local Postgres; pnpm db:migrate; pnpm --filter @auction/db db:roles
pnpm turbo run typecheck                      # 88/88 OK
pnpm exec biome check .                       # OK (3 pre-existing warnings)
# all 30 lint:* / ci:* guards from the review list, incl. lint:e2e-tags: OK; lint-queue-registry: OK
# ci:auth-terraform-env needs the external infra main.tf (CI passes the path): not runnable here;
#   node --test of its own tests plus terraform-parity and identity-boundary: 12/12 pass
(apps/api) vitest run --maxWorkers=2 src/routes src/middleware src/services src/integration   # 659 files, 7190 passed, 1 skipped
(packages/persistence) vitest run --maxWorkers=2 drizzle-payout drizzle-buyer-default drizzle-staff-seller-proceeds drizzle-payment  # 19 files, 85 passed (real Postgres)
(packages/types) vitest run                   # 340 passed
(apps/web) vitest run --maxWorkers=2 src/lib/actions/admin src/lib/admin/finance src/lib/actions/admin-stripe-connect \
  src/components/admin/legal-entities src/lib/auth/step-up                # 51 files, 393 passed
# Revert proofs (local only): see the findings above.
```

Verdict: FIX FIRST
- Remaining 1 must be fixed before merge: the web admin Connect actions must route `step_up_required` to re-authentication, with a test.
- Remaining 2 and 3 are small and should be fixed in the same pass.

## Fixes after final recheck

All three remaining items fixed in commit `3e306ed3` on `fix/payments-staff-only` (normal push; `origin/main` was already merged, nothing to merge).

1. **Web Connect actions now hand `step_up_required` to re-authentication (must fix).**
   - `admin-stripe-connect.actions.ts` returns `stepUpRequiredFailure()` when the API refuses with the step-up code, and now returns the shared `ActionResult` shape (status kept on other refusals).
   - `admin-stripe-connect-actions.tsx` uses `useAdminStepUp()`: a stale sign-in opens the "Confirm it's you" dialog instead of the raw "That did not work" notice.
   - Both actions added to `new-dangerous-routes.step-up.test.ts` (step-up passes through; other refusals keep no code). New component test covers the dialog for sync and link, and the in-place notice for other failures.
2. **Both audit event types registered and labelled.** Added to `ALL_LIVE_DOMAIN_EVENT_TYPES` and the event metadata map (`piiClassification: "none"`, payload is only the entity id) in `packages/types/src/domain-event-catalog/registry.ts`, with labels in `domain-event-labels.ts`. New test checks both are live, labelled and offered in the audit action filter.
3. **Web pre-check uses `PAYOUT_PROCESS_ACCESS`.** The actions pre-check it (unit test asserts the capability and that no service call is made on denial). The stripe tab loader computes `canManageConnect`, and the component renders nothing without it (test).

### Evidence
- Revert proof (local only, restored afterwards): with the three source changes and the registry/labels stashed, 9 of the new/extended web tests fail (step-up for both actions, capability pre-check, success shape, hidden buttons, step-up dialog for both, label/registry tests); with the fixes all pass.
- `pnpm turbo run typecheck`: 88/88 OK. `pnpm exec biome check .`: OK (3 pre-existing warnings).
- All 30 static guards from the previous list pass, including `lint:e2e-tags`, `lint:e2e-portfolio`, `lint:admin-capability-drift`, and `lint-queue-registry`.
- `apps/web` vitest (`src/lib/actions src/lib/admin src/components/admin src/lib/auth/step-up src/app/admin`, `--maxWorkers=2`): 485 files, 3539 passed.
- `packages/types` vitest: 340 passed.
- `apps/api` vitest (`src/services/admin src/routes src/integration`, `--maxWorkers=2`): 213 files passed, 3 skipped, 2974 tests passed. A wider `src/middleware src/services` run was killed (out of memory), so it is not counted; this change does not touch API code.
- Not run: real-Postgres persistence suites (no database server in this run; no persistence code changed) and `ci:auth-terraform-env` (needs external infra file).

## Final recheck 2 (head 3e306ed3)

Rechecked 2026-11-25 at `3e306ed3`. The head merges cleanly with current `origin/main` (`a27c74a7`: #1716 and #1714, neither touches payments, payouts, Connect or staff access). Because there was no conflict, nothing was merged or pushed to `fix/payments-staff-only`. Every check below ran on a **local merge** of the head with `origin/main`. That merge was not pushed.

### Remaining items: all fixed, each proven by a test that fails without the fix

Every revert was local only and was restored with `git checkout -- .`. When `packages/types` was involved, it was rebuilt both after the revert and after the restore, because the web app reads that package through `dist`.

| # | Item | Revert | Failing tests |
|---|---|---|---|
| 1 | Connect actions hand `step_up_required` to re-authentication | Remove the `stepUpErrorCode(res)` → `stepUpRequiredFailure()` line from both actions in `admin-stripe-connect.actions.ts` | `new-dangerous-routes.step-up.test.ts`: "stripe connect sync" and "stripe connect onboarding link" |
| 1 | The component follows the refusal into the "Confirm it's you" dialog | Remove the `stepUp.handle(res, …)` lines from `admin-stripe-connect-actions.tsx` | "opens the sign-in-again dialog instead of a raw failure when sync needs step-up" and "does the same for the onboarding link" |
| 2 | Labels for the two audit event types | Remove both labels from `domain-event-labels.ts` | "has a written label for every event the platform emits" and "registers and labels the staff Connect audit events" |
| 2 | Registration in `ALL_LIVE_DOMAIN_EVENT_TYPES` | Remove both entries and their overrides from `registry.ts`, then rebuild types | "registers and labels the staff Connect audit events" (the `packages/types` tests alone still pass, 340/340) |
| 3 | The web pre-check uses `PAYOUT_PROCESS_ACCESS` | Put the actions back to `LEGAL_ENTITY_BROWSE_ACCESS` | "pre-checks the same capability as the API (payout processing)" |
| 3 | The buttons are hidden without payout access | Remove `if (!canManage) return null;` | "hides the tools without payout processing access" |

Code read:
- **Item 1:** the actions now return the shared `ActionResult` shape. They pass the HTTP status through on other refusals and handle a missing URL.
- **Item 2:** the audit payload is only `legalEntityId`, which is treated as a reference key, so `piiClassification: "none"` is correct. The onboarding URL is still never written to the event.
- **Item 3:** the stripe tab loader works out `canManageConnect` with `userHasAccessTo(…, PAYOUT_PROCESS_ACCESS)`, the same capability the API enforces. If the session lookup fails, it hides the buttons (fails closed).

The earlier fixes still hold:
- `drizzle-payout.unsettled-capture.integration.test.ts` passes against real Postgres.
- The step-up and audit tests for onboarding link and sync pass in the full `apps/api` run.

### Regressions: none found

| Check (local merge with `origin/main`) | Result |
|---|---|
| `pnpm exec biome check .` | ok (the same 3 pre-existing warnings) |
| `pnpm turbo run typecheck` | 88/88 |
| Static guards from `ci:verify`, incl. `lint:e2e-tags`, `lint:e2e-portfolio`, `lint:admin-capability-drift`, `lint:lib-admin-boundaries`, `lint:staff-route-composition` and `lint-queue-registry` | 31/31 pass |
| `apps/web` (`src/lib/actions src/lib/admin src/components/admin src/lib/auth/step-up src/app/admin`) | 485 files, 3539 passed |
| `packages/types` | 340 passed |
| `apps/api`, whole suite incl. integration (Postgres 16, freshly migrated, `db:roles` applied) | 796 files, 8151 passed, 1 skipped |
| `packages/persistence` (real Postgres) | 1181 passed, 19 skipped |

Not run: e2e, the web build, and `ci:auth-terraform-env` (it needs the external infra file).

Process note, not a code issue: fix commit `3e306ed3` is authored as `Claude <noreply@anthropic.com>`, not as the repo's configured identity. History was not rewritten.

Verdict: SHIP

## Merge with main

`origin/main` was merged into `fix/payments-staff-only` with a normal merge commit (no rebase).

**Conflict.** One file, `packages/persistence/src/repositories/drizzle-payout.repository.ts`: both sides extended the doc comment of `awaitingSettlement()`. The SQL merged without a conflict. Both paragraphs are kept: this branch's rule that a payment must be backed by a Stripe charge or payment intent, and main's hold on payments of a dispute that still waits for staff to allocate it.

**Semantic fix.** Main's new `drizzle-payout.dispute-hold.integration.test.ts` seeded captured payments with no Stripe charge or intent, which this branch's money-backed rule rightly excludes, so the test failed after the merge. The fixtures now carry a unique charge id; the production code is unchanged.

**Verified locally** (Postgres 16, `--maxWorkers=2`): tsc for types, persistence, api, worker and web; `biome check .`; the repo `lint:*` guards; persistence payout, payment, private-sale-deal and buyer-default suites; api payout, payment, stripe, stripe-webhook, disputes and payment-group suites plus `payments.security`; web admin and actions suites; worker projectors and container suites; types suites. All pass.

Not run: e2e and the web build.
