# Review: PR #1722, LAX Shop payouts held for open disputes, refund retry reconciled with Stripe, payee changes gated

Reviewed at PR head `0d76f9b3` (base `a27c74a7`). Audit: `origin/review-notes-audit-payments-staff:audit.md`, findings P1-4, P1-5 and P1-6. P1-7 is out of scope.

## Summary

The server-side fixes are correct, and each sits in the right layer.

- **P1-4.** Payouts are no longer released on `blockedReason` alone. The `NOT EXISTS (opened dispute on the line's order)` guard is applied on every live path that releases money:
  - eligibility, `pending_refund_period` to `due`, in both the select and the guarded update;
  - the Connect transfer job, in both the candidate select and the `FOR UPDATE SKIP LOCKED` re-check inside the transfer transaction;
  - manual mark-paid.

  I reproduced the audit's own scenario against real Postgres in a scratch test (not committed): the dispute webhook arrives while the line is `pending_possession`, possession is recorded, and the payout stays held on all three paths. It is released once the dispute closes as won. The scratch test fails when either guard is reverted.
- **P1-5.**
  - The retry now reads the refund's state back from Stripe.
  - On failed or cancelled, it releases the failed Stripe refund id and moves to a new idempotency key (`submit_generation`, migration 0418).
  - It refuses when Stripe reports succeeded or pending, or cannot be reached.
  - It ignores late events about the earlier send.
  - Retrying is idempotent through the admin key and the row lock.

  Stripe is mocked in every test.
- **P1-6.** At the API, link and unlink need `payout.mark_paid` plus a recent sign-in. Both routes are on the shared step-up list, and both are audited under that capability.

The full shop-api suite (361 files, connecting as `shop_app` the way CI does), the db, shop-contracts and shop-admin suites, tsc, biome and every static guard all pass.

One user-facing regression blocks shipping. The LAX Admin artist page still shows the sign-in controls based on `catalogue.write`. Catalogue editors now get a 403 on every attempt. Finance staff, who hold the new capability, cannot open the artist page at all. So in practice only `shop_admin` can link or unlink. The fix is small but needs a product decision, so I have not pushed one. Finding 1 has the details.

## Findings

1. **The staff UI still gates the artist sign-in controls on the old capability** (regression, medium).
   - **Where:**
     - `apps/shop-admin/src/components/artists/artist-record-page.client.tsx:382` renders the "Sign-in" section (Link sign-in / Unlink sign-in…) when `canWrite` is true.
     - `canWrite` is `permissions.write` (`apps/shop-admin/src/server/domain/artwork-editor.vm.ts:85`), which means `catalogue.write`.
     - The API now requires `payout.mark_paid` (`apps/shop-api/src/routes/admin/v1/admin-artist-identity.routes.ts:49,81`).
     - The artist detail read the page needs is `catalogue.read` (`apps/shop-api/src/routes/admin/v1/admin-read.routes.ts:372`). The `finance` role is not granted it (`packages/shop-domain/src/staff-capabilities.ts`, `finance:`).
   - **Failure scenario:**
     - A `catalogue_editor` opens an artist, enters an email and presses "Link sign-in". The form shows a 403 error every time, for a control that worked before this PR.
     - A `finance` user cannot reach the artist page at all, so they cannot use the capability the PR gives them.
     - Only `shop_admin`, which holds both capabilities, can link or unlink from LAX Admin. The PR description says finance can do it.
   - **Fix:**
     - Add a `linkSignIn` (payee) permission derived from `payout.mark_paid` to `loadArtistPage`'s permissions, and render the Sign-in section on that permission instead of `canWrite`.
     - Decide whether finance should reach the artist page, either by granting `catalogue.read` or by moving the link control to a finance-reachable screen. Otherwise document that only `shop_admin` relinks.
     - Add a shop-admin VM or component test showing the section is hidden for `catalogue.write`-only staff.

2. **The generation round-trip through Stripe metadata is load-bearing but untested** (test coverage, low).
   - **Where:**
     - `apps/shop-api/src/infrastructure/stripe-payment-refund.gateway.ts:27` writes `shop_refund_generation`.
     - `apps/shop-api/src/infrastructure/stripe-webhook.dto.ts:271` parses it.
     - The stale-event check at `apps/shop-api/src/infrastructure/handlers/webhooks/complete-refund.handler.ts:116` relies on both.
   - **Failure scenario:**
     - I reverted the DTO change and the whole `src/infrastructure` suite still passed (160 files). Reverting the gateway metadata line is not caught by any test either.
     - If either line regresses, events about the resent refund carry generation 0. Any of those events that reaches the fallback lookup, before the submission job has stored the new Stripe refund id, is then dropped as "stale". A `refund.failed` for the new send could be ignored and the refund would stay pending, which is the P1-5 symptom again.
   - **Fix:**
     - Add a DTO unit test in `stripe-webhook.dto.test.ts`: `metadata.shop_refund_generation: "1"` gives `shopRefundGeneration: 1`, and a missing, zero or garbage value gives no generation.
     - Add a gateway test with a mocked `stripe.refunds.create` asserting the metadata and idempotency key.
     - Add one integration case: an event for generation 1 arrives before the id is linked, and is applied.

## Nits

- `retry-refund.handler.ts:40`: `gateway?: PaymentRefundGateway` is optional, with a silent fallback ("Stripe is not available", line 55). The container always passes one. Making it required keeps the dependency explicit, and a test that forgets it then fails to compile instead of exercising the refusal path by accident.
- `retry-refund.handler.ts:44` runs the Stripe pre-check before `withAdminIdempotency`. Two edge cases follow:
  - Replaying a retry that already completed, after the resent refund has also failed, makes an extra Stripe GET.
  - If Stripe is unreachable at that moment, the replay returns 409 instead of the stored response.

  Short-circuiting on an existing idempotency record first would keep replays pure.
- `link-artist-identity.ts:37,87`: the doc comment ("staff linking by hand use `catalogue.write`") and the `?? "catalogue.write"` default are now stale. Staff linking passes `payout.mark_paid` and application acceptance passes its own capability. Update the comment, or make `capability` required.
- No test asserts the audit capability on link and unlink (`link-artist-identity.handler.ts:65,103`). Reverting that file leaves the route and audit-remediation suites green. A one-line assertion in the route or integration test would pin it.
- `phase/drizzle-payout.writer.ts:27` guards a writer that nothing wires up: `createDrizzlePayoutWriter` is exported but never constructed in `container.ts`. The change is harmless, but the dead writer could be deleted, or the PR description could say it is not a live path.
- `shop_dispute` has no index on `order_id` (`packages/db/src/schema/shop-commerce.ts:1694` has only the Stripe id). The new correlated `NOT EXISTS` runs for every candidate row in the eligibility and transfer selects. That is fine at today's volume. Consider `shop_dispute_order_idx` in a follow-up migration.
- The payout list still offers "Mark paid" on a line held by an open dispute (`apps/shop-admin/src/server/domain/payout-list.vm.ts:41`). The server now refuses with a clear 409. Showing the hold is P2-12 territory and can follow separately.
- The PR description says three `shop_app` privilege integration tests fail locally because of a superuser connection. With `DATABASE_URL_SHOP` connecting as `shop_app`, as CI does, the full shop-api suite passed with no failures. The caveat can be dropped.

## Checked and correct

- **P1-4, every release path.** These are all the writers of `shop_payout_ledger` in shop-api:
  - **Paths that release money:** eligibility, the transfer job and admin mark-paid are all guarded.
  - **Paths that cannot release money:** record-possession (admin handler and fulfilment phase writer), refund settlement, cancel-after-possession, print swap (repoint/cancel/create), and the dispute webhook itself.
  - **Readers only:** the other repositories (worker accounting, persistence books) read the ledger and do not write it.
- **P1-4, concurrency.** The transfer runs inside the transaction that holds the row lock. A dispute webhook that commits first either holds that row's lock (the transfer skips the row) or is seen by the re-check. A dispute that arrives after the transfer commits is handled by the existing paid-then-lost clawback path.
- **P1-4, statuses.** Only the `opened` status holds a payout. A won dispute releases it through the normal flow. A lost dispute cancels it. A dispute that closes without an outcome stays `opened` and so keeps holding, which fails closed (P2-12).
- **P1-5, the state machine.**
  - A failed row with a Stripe id first gets a Stripe read, then a locked re-check that the id has not changed.
  - The id is cleared and the generation is incremented in the same update that sets `pending`.
  - The submission job sends `${id}:retry-N` along with the generation metadata.
  - A late event for the old refund misses on `stripe_refund_id`, then is ignored by the generation check in the metadata fallback, before any phantom `stripe_dashboard` row could be inserted.
  - Events for the new refund link by id, or through the fallback at an equal generation.
  - The status-rank merge still lets the new send reach `succeeded`.
  - The balance check still excludes the row itself.
  - Rows that never reached Stripe keep generation 0 and their original key.
- **P1-5, the gateway.** Stripe statuses map correctly (`canceled` to cancelled; `requires_action` and unknown statuses count as pending and are not resent), and Stripe errors become a refusal.
- **Migration 0418.**
  - It is additive (`DEFAULT 0 NOT NULL` plus a CHECK), and its journal entry has idx 410 with a strictly later `when`.
  - The rollback drops the constraint, then the column, then its ledger row.
  - I ran the round trip on real Postgres: rollback (column gone, ledger row deleted), then `db:migrate` again (column `DEFAULT 0 NOT NULL` and the constraint are back).
  - No column grant change is needed: `shop_app` has table-level access, and the worker's column list does not include it.
- **P1-6.**
  - Catalogue editors are refused, finance users without a recent sign-in are refused, and finance with a recent sign-in can link and unlink.
  - The path is on `SHOP_ADMIN_STEP_UP_PATHS`, and the BFF proxy policy reads that list.
  - Relinking an artist who is already linked needs an unlink first, so changing the payee always passes through the payout-gated route.
  - Other writers of `shop_artist.identity_subject_id`: application acceptance only links a newly created artist (first link, as the PR says), and the identity-merge runner is a system process. Nothing a staff member can call changes `shop_artist.party_id` or `shop_party.identity_subject_id`.
- **P1-7.** Not touched: `drizzle-payment-event.processor.ts` and `drizzle-print-swap.store.ts` keep `gross = net = unit price`.
- **Tests fail without the fix.** I reverted each file locally and confirmed:
  - transfer handler: the dispute transfer test fails;
  - eligibility handler: the dispute eligibility test fails;
  - mark-paid handler: the manual test fails;
  - retry handler: 5 of the new refund tests fail;
  - submission runner: the resend test fails;
  - complete-refund handler: the stale-event test fails;
  - routes file: all 5 route tests fail;
  - `staff-step-up.ts`, with shop-contracts rebuilt: 2 guard tests fail.

  The exceptions are listed above: the DTO and gateway metadata (finding 2), the audit capability (nit), and the phase writer (dead code).
- **Layering and idioms.** The guard is an infrastructure SQL helper used by infrastructure handlers. The port holds only the type and the key derivation. Route guard order matches the other step-up routes. `lint:layers`, `lint:deps` and `lint:admin-capability-drift` are green.

## Commands run

```
# env: Postgres 16 and Redis local; fresh databases migrated at PR head with db:migrate + db:roles
# DATABASE_URL / MIGRATION_TEST_DATABASE_URL / DATABASE_URL_OWNER = postgres owner,
# DATABASE_URL_SHOP = postgresql://shop_app:...  (same as CI)
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/db...
pnpm --filter @auction/db db:migrate && pnpm --filter @auction/db db:roles
pnpm turbo run typecheck --filter=@auction/shop-api --filter=@auction/db --filter=@auction/shop-admin --filter=@auction/shop-contracts   # pass
pnpm exec biome check .                                                                    # pass
pnpm lint:ui-guardrails lint:client-boundary lint:admin-capability-drift lint:deps lint:layers \
  lint:web-guardrails lint:web-hop-links lint:lib-admin-boundaries lint:staff-legacy-shell \
  lint:bid-public-kit lint:web-barrel-imports lint:datetime lint:staff-route-composition \
  lint:z-schema-transform lint:e2e-portfolio lint:e2e-tags lint:test-mocks lint:client-copy \
  lint:brand-name lint:seller-commission lint:compositor lint:route-js-budget                # all pass (run one by one)
node scripts/lint-queue-registry.mjs                                                       # pass
pnpm ci:shop-architecture ci:seo-migration ci:docker-patches ci:identity-boundary \
  ci:identity-extractability ci:identity-exit-criteria                                     # all pass
node scripts/ci/verify-migration-pairs.mjs                                                 # Verified 21 pairs (scope 0137-0161; 0418 checked by hand below)
(apps/shop-api)       vitest run --maxWorkers=2     # fresh DB: 361 files, 3927 tests passed, none skipped
                                                    # (an earlier run on a DB reused across runs failed 13 tests on
                                                    # leftover fixture data; all 7 files pass on a fresh DB)
(packages/db)         vitest run --maxWorkers=2     # fresh DB: 263 passed, 2 skipped (contract suites, unrelated)
(packages/shop-contracts) vitest run                # 131 passed
(apps/shop-admin)     vitest run --maxWorkers=2     # 204 files, 2136 tests passed
psql -f packages/db/drizzle/0418_rollback.sql; pnpm --filter @auction/db db:migrate        # round trip OK
# revert-to-main of each source file, one at a time, then the affected suite (results above); restored after
# scratch integration test (not committed): dispute webhook on a pending_possession line -> possession -> eligibility,
#   transfer, mark-paid all hold -> dispute won -> transfer pays; fails with either guard reverted
```

Verdict: FIX FIRST

## Fixes after review

Pushed to `fix/lax-payout-dispute-refund-payee` (merged `origin/main` first; the merge was clean).

- **Finding 1 (blocking): the artist sign-in controls were gated on the wrong capability.**
  - `artworkPermissions` now returns `linkSignIn`, derived from `payout.mark_paid`, the capability the API requires.
  - The artist page passes it to `ArtistRecordPage` as `canLinkSignIn`, and the "Sign-in" section renders on that instead of `canWrite`. Catalogue editors no longer see a control that always returns 403, and staff holding the payout capability see it.
  - Tests: the view-model test asserts `linkSignIn` follows `payout.mark_paid` and not `catalogue.write`. A new component test renders the artist page: the section is hidden for `canLinkSignIn: false` and shown for `true`. It fails with the old `canWrite` gate.
  - **Open product decision, not changed:** the `finance` role still lacks `catalogue.read`, so finance cannot open the artist page. Until finance is granted that read, or the control moves to a screen finance can reach, `shop_admin` is the only role that can link or unlink from LAX Admin. I did not widen role grants unattended.
- **Finding 2 (test coverage): the generation round trip through Stripe metadata.**
  - DTO unit test: `shop_refund_generation: "1"` parses to generation 1. A missing, zero, negative, fractional or non-numeric value gives none.
  - Gateway unit test (Stripe mocked): `refunds.create` receives the generation metadata and the generation's idempotency key.
  - Integration test (real Postgres): an event for generation 1 that arrives before the new Stripe id is linked is applied, not ignored as stale.
  - The DTO and gateway tests fail when their source lines are reverted.
- Nits are not addressed in this push.

Results (fresh database per package, connecting as `shop_app` like CI, `--maxWorkers=2`):

- tsc, biome and every guard from the commands list above: pass.
- shop-admin: 205 files, 2139 tests passed.
- db: 263 files passed, 2 skipped (contract suites, unrelated).
- shop-api: 361 of 362 files passed. The three failures are all in `framing.integration.test.ts`, which depends on seeded framing data that another file changes when files run together. That file, and the rest of `src/infrastructure/framing`, passes (32 tests) on a fresh database. It does not involve this PR.
- persistence: 185 of 190 files passed in the parallel run. The failures were artwork-register integration files deleting rows from shared tables while other files ran. Those files, and the payout files, pass when run one at a time (artwork-register 158 passed; payout 17 passed). This PR does not touch them.

## Merge with main

Merged `origin/main` (`94e175c1`, 7 commits ahead) into `fix/lax-payout-dispute-refund-payee` as a normal merge commit, `0ba5b758`. No rebase and no force push.

- **Conflict: migration number 0418.** Main added `0418_bid_max_auto_bid_set_at` (#1718) with the same journal `idx` (410), the same `when` (`1814356800000`) and the same `0418_rollback.sql` as this PR's migration.
  - Main's 0418 files and journal entry are kept unchanged.
  - This PR's migration is now `0419_shop_refund_submit_generation.sql`, journal `idx` 411, `when` `1814443200000` (strictly after main's 0418).
  - Its rollback is now `0419_rollback.sql` and deletes the ledger row for `1814443200000`. Before, it pointed at the timestamp main's 0418 now uses, so it would have removed the wrong ledger row.
  - The structure test is renamed to `migration-0419-shop-refund-submit-generation.test.ts` and points at the new tag and rollback. The schema comment in `shop-commerce.ts` now says 0419.
  - No other file conflicted.
- **Round trip on real Postgres:** `db:migrate` applies 0418 and then 0419. Running `0419_rollback.sql` drops the column and its ledger row, and leaves main's 0418 column and ledger row in place. Running `db:migrate` again brings back `submit_generation` (`DEFAULT 0 NOT NULL`) and `shop_refund_submit_generation_nonnegative`. `verify-migration-pairs.mjs` passes.
- **Checks on the merge commit.** Each package ran on a fresh database, migrated with `db:migrate` and `db:roles`, connecting as `shop_app` like CI, with `--maxWorkers=2`:
  - tsc (shop-api, db, shop-admin, shop-contracts, persistence and their dependencies): pass.
  - `biome check .`: pass. There are 3 warnings and no errors.
  - Every `lint:*` and `ci:*` guard in the commands list above, plus `lint:legal-names`, `lint:staff-list-template` and `lint-queue-registry`: pass.
  - shop-api: 362 files and 3930 tests passed, none failed. It ran in 2 shards, each on its own database. The `framing.integration.test.ts` failures noted after the review did not happen here.
  - db: 264 files passed and 2 skipped (contract suites); 1523 tests passed.
  - shop-contracts: 18 files and 131 tests passed.
  - shop-admin: 205 files and 2139 tests passed.
  - persistence: 191 files passed and 1 skipped; 1188 tests passed. The shared-table failures seen in the earlier parallel run did not happen on a fresh database.
- **Stale text:** the PR description still says "migration 0418" in two places. It should say 0419. The description was not edited in this run.

## Final recheck

This covers only findings 1 and 2 and the "Fixes after review" section, checked on the merge commit `0ba5b758`. To show each test needs its fix, the fixed source was changed back and the test rerun, then the source was restored. The tree was clean afterwards.

- **Finding 1 (the sign-in controls were gated on `catalogue.write`): fixed.**
  - `artworkPermissions` derives `linkSignIn` from `payout.mark_paid`. `loadArtistPage` returns it through `ArtworkPermissions`, the artist page passes it as `canLinkSignIn`, and the Sign-in section renders on it. That matches the API's capability on both link and unlink.
  - Gating the section on `canWrite` again makes both component tests fail: the section shows for catalogue editors and is hidden from staff with the payout capability.
  - Deriving `linkSignIn` from `catalogue.write` again makes both view-model tests fail.
  - The one-line prop wiring in `artists/[artistId]/page.tsx` has no test of its own. tsc requires the prop, so the remaining risk is passing the wrong boolean into it. That is minor.
  - **Open product decision, not a code defect:** `finance` still lacks `catalogue.read` on current main (`packages/shop-domain/src/staff-capabilities.ts`), so finance users cannot open the artist page. Until finance gets that read, or the control moves to a screen finance can reach, only `shop_admin` can link or unlink from LAX Admin. This fails closed: no one is shown a control the API refuses.
- **Finding 2 (the generation round trip through Stripe metadata was untested): fixed.**
  - DTO: removing the `shopRefundGeneration` spread in `stripe-webhook.dto.ts` fails the new DTO test.
  - Gateway: removing the `shop_refund_generation` metadata line in `stripe-payment-refund.gateway.ts` fails the new gateway test. Stripe is mocked and no live calls are made.
  - Integration: making the stale-event check in `complete-refund.handler.ts` ignore the event's generation, which is the same effect as the generation being lost in transit, fails "applies an event about the resent refund that arrives before its Stripe id is linked" (real Postgres). The other 14 refund-safety tests still pass.
- The nits were not addressed in the fix push and are unchanged. None of them blocks.

Remaining items, none blocking:

1. Update the PR description: migration 0418 is now 0419 (two places).
2. Product decision: whether finance should reach the artist page (grant `catalogue.read`, or move the control). Until then, only `shop_admin` relinks.

Verdict: SHIP
