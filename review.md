# Review: PR #1714, ending a saleroom sale settles its lots; a voided lot no longer holds a sale open

Reviewed head `630a67c1` (branch `fix/bid-sale-ending`) against `main` `9cd61ee3`. Audit items: P1-6 and P1-9 in `review-notes-audit-bid-journey:audit.md`.

## Summary

The core of both audit fixes is right.

- **P1-6.** "Mark sale ended" now hands every `active` lot to `ClerkLotOutcomeService.finalizeActiveLotsPastEnd`. That calls `runFinalizeLotTransaction`, the same function the timed close (`finalizeTimedLotEnding`), the clerk hammer and the saleroom `closeSession` use. Each lot is locked with `FOR UPDATE`, gets a winner, no sale or void, one `lot.ended` record, staged notices and post-commit won/lost notices. No settlement logic is copied.
- **P1-9.** `isClosedLotStatus` (`ended`, `cancelled`, `voided`) is defined once in `@auction/types`. The sale reconciler and the saleroom advance guard both use it.
- The new tests fail without the fix: 6 failures when the three production files are reverted locally, including both real-Postgres integration tests.

Two gaps remain in the part of the end path the PR rewrote: lots that were still `scheduled` when the sale was read, and the sale row itself. Both reproduce against real Postgres.

1. Two concurrent "end sale" calls both succeed. `sale.ended` is published twice, and a `lot.ended` record is written twice for each scheduled lot.
2. A scheduled lot that is put on the block while the sale is being ended is closed by a blind status write. A bid placed on it in that window keeps its winning-bid row, the lot gets no winner and no notices go out. This is the P1-6 failure mode, on a narrower window.

The brief requires idempotency on retry and on concurrent end, and (1) fails that. Neither fix is purely mechanical (each needs a lock and a test), so I did not push one.

## Findings

### 1. A concurrent double end publishes `sale.ended` twice and records `lot.ended` twice for each scheduled lot

- **Where:** `apps/api/src/services/sale-status-transition.service.ts:71,80` checks sale status on an unlocked read outside the transaction. Then `:103-118` runs `lotRepo.updateStatus(l.id, "ended")` plus `recordEnded` for every lot in the stale `endingLots` list, followed by an unconditional `saleRepo.updateStatus(saleId, "ended")` and `sale.ended` publish at `:119-131`.
- **Failure scenario:** a staff member double-submits "End sale", or two staff end the same sale at once. Both requests read the sale as `active`. Lots being bid on are settled once, because the lot lock makes the second `runFinalizeLotTransaction` return null. That part is correct. Both requests then run the close transaction. A scratch real-Postgres probe (not committed) with a real `DrizzleTransactionRunner`, a domain-event sink and a recorder returned `ok` for both calls. It recorded `lot.ended` (no_sale) twice for the scheduled lot and published `sale.ended` twice. Downstream, `lot.ended` feeds the invoice-initiation, unsold-choice-deadline, Xero and Zoho listing projectors, and `sale.ended` feeds the Zoho listing trigger and admin metrics. Each of those then depends on its own dedupe. The write path before this PR had the same race, but the PR rewrote this block and the brief requires idempotent concurrent end.
- **Fix:** inside the transaction:
  - Lock the sale row, or make the update conditional (`... WHERE id = $1 AND status IN ('active','scheduled')`). If nothing changed, return the current state without publishing.
  - Load each scheduled lot with `findByIdForUpdate` and close it only if it is still `scheduled`.
  - Add a real-Postgres test that fires two ends with `Promise.all` and asserts one `sale.ended` and one `lot.ended` per lot.

### 2. A scheduled lot that goes on the block during the end is closed unsettled, or left active in an ended sale

- **Where:**
  - `apps/api/src/services/sale-status-transition.service.ts:96-98` re-reads the lots to pick out the scheduled ones.
  - `:104` and `:135` close them with `lotRepo.updateStatus`, an unconditional `UPDATE ... WHERE id` that takes no lock (`packages/persistence/src/repositories/drizzle-lot.repository.ts:279`).
  - Concurrently, `SaleroomSessionControlService.advanceToLot` (`apps/api/src/services/saleroom/saleroom-session-control.service.ts:117-142`) activates a scheduled lot and does not check whether the sale is ending or ended. Manual end does not close the saleroom session.
- **Failure scenario:**
  - (a) Staff end the sale. After the re-read at `:96`, the clerk puts lot L on the block (`scheduled` becomes `active`) and a bid lands. The close transaction then sets L to `ended` with outcome `no_sale`. A probe that injects the activation and bid at that point ended with L `ended`, `winnerId` null, and the bid row still `is_winning = true`. No won/lost notices and no invoice follow. This is the P1-6 scenario that the PR closes for lots that were already active.
  - (b) If L is activated after `finalizeActiveLotsPastEnd` reads its list but before the re-read, L is neither settled nor closed. The sale goes to `ended` with L still `active` and its session still live. The window is short, but both actions are ordinary clerk and staff actions on the same screen.
- **Fix:**
  - Close scheduled lots only under `findByIdForUpdate` and only while they are still `scheduled`.
  - After the close, settle any lot that has become `active` through the same `finalizeActiveLotsPastEnd`, which is idempotent. One option is to loop until no lot is `active`, then end the sale in the same locked step as finding 1.
  - Make `advanceToLot` refuse when the sale is not `active`/`scheduled`, or have manual end close the saleroom session as `closeSession` does.

### 3. The integration test does not exercise the production branch of the end path

- **Where:** `apps/api/src/services/sale-ending.integration.test.ts:113-125` builds the service with `transactionRunner`, `domainEventSink` and `lotLifecycleRecording` all `null`. That runs the fallback branch at `sale-status-transition.service.ts:133-163`. Production wires all three (`apps/api/src/container/create-lot-catalog-services.ts:347-359`) and takes `:99-132`, which is covered only by mocked unit tests.
- **Failure scenario:** a regression in the transactional branch (for example the `sale.ended` publish, or `recordEnded` for scheduled lots) passes the integration suite. No test asserts that `lot.ended`, notices or `sale.ended` happen exactly once per lot or sale.
- **Fix:** run the integration case with a real `DrizzleTransactionRunner`, the domain-event sink and the lifecycle recorder, and assert event counts. Combine this with the concurrency test from finding 1. Optionally add the passed-reserve case: I probed it and it is correct (lot `ended`, no winner, winning bid cleared), but it is untested.

## Nits

- `sale-status-transition.service.ts:87-94`: lot jobs are cancelled before the missing-settlement check throws. In a mis-wired container that would leave active lots with no end job and the sale still active. Check `this.lotSettlement` before cancelling. Production wires it, so this is cosmetic.
- Lots settled by a manual sale end are recorded with trigger `clerk_hammer` (from `runFinalizeLotTransaction`, `ignoreEndTime = true`), not `onsite_sale_end`. No worker projector reads `trigger`, but the lifecycle journal no longer shows that the sale end closed these lots. Consider passing the trigger through `finalizeActiveLotsPastEnd`.
- `sale-status-transition.service.ts:96`: the second `findBySaleId` is a full re-read of every lot. It is fine at saleroom sizes, but fold it into the locked per-lot read from finding 2.

## Checked and correct

- **One settlement path:** manual end, timed end (`TimedLotTransitionRunner.processEndJob` → `finalizeTimedLotEnding`), clerk hammer and saleroom `closeSession` all reach `runFinalizeLotTransaction`. The PR adds no copy.
- **Lot states:**
  - `active` with bids above reserve: winner set, winning bid kept (integration test).
  - `active` with no bids: no sale (integration test).
  - `active` with bids below reserve (passed reserve): no sale, winning bid cleared (my probe).
  - Anti-shilling void: same code as timed close.
  - `scheduled`: closed as no sale (see finding 2 for the race).
  - Already `ended`, `cancelled` (withdrawn) or `voided`: untouched.
  - The reconciler now ends a sale whose lots are `ended` and `voided` (integration test). The advance guard rejects all three closed states (unit test).
- **Exactly once for already-active lots:** the lot row lock plus the `status !== "active"` early return make notices, notice staging, `lot.ended` (which drives invoice initiation, Xero and Zoho) and post-commit won/lost notices fire once under retry or a concurrent end. This was confirmed in the concurrency probe: the winner was set once.
- **Retry after partial failure:** if settlement commits and the sale-end transaction fails, a retry finds the sale still `active`, settles nothing new and closes the rest.
- **Migration:** none. The DB enum already includes `voided`, and `closedLotStatuses` uses `satisfies readonly LotStatus[]`.
- **Wiring:** `lotLifecycleService` is in scope where `SaleStatusTransitionService` is built, and it is the only production construction site.
- **Tests fail without the fix:** reverting the three production files (kept local, not pushed) failed 6 tests in 4 files: both integration tests, two `markOnsiteSaleEnded` unit tests, the reconciler voided test and the advance-rejects-voided test.

## Commands run

```
git fetch origin pull/1714/head:pr1714 && git checkout pr1714
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/db... --filter=@auction/api^... --concurrency=2
# local Postgres 16, then packages/db: pnpm db:migrate
DATABASE_URL=... npx vitest run --maxWorkers=2 src/services/sale-ending.integration.test.ts \
  src/services/sale-status-transition.service.test.ts src/services/sale-lifecycle.service.test.ts \
  src/services/saleroom.service.test.ts src/services/lot-lifecycle            # 57/57 pass
git checkout origin/main -- <3 production files>; rerun the four files       # 6 fail, as intended
git checkout HEAD -- .
# scratch real-Postgres probes for concurrent end, activation race, passed reserve (deleted, never committed)
pnpm --filter @auction/api --filter @auction/types --filter @auction/lot-lifecycle-app typecheck   # pass
npx biome check <changed files>                                               # clean
pnpm lint:layers lint:deps lint:test-mocks lint:datetime lint:legal-names lint:brand-name \
  lint:admin-capability-drift lint:e2e-tags                                   # all pass
(cd apps/api && npx vitest run --maxWorkers=2)                                # full API suite: see below
```

Full API suite on the PR head against local Postgres: 790 files, 8095 passed, 1 skipped, 1 failed. The one failure is `src/services/seller-proceeds/record-signed-agreement.integration.test.ts`. On `origin/main` it fails the same way (`set local role api_app` rejected), so it is an environment and role-setup issue and unrelated to this PR.

Verdict: FIX FIRST

## Fixes after review

All fixes are in commit `1f1c6ad2` on `fix/bid-sale-ending` (after merging `origin/main`, merge commit `e325e36c`).

| Item | Fix | Test (fails without the fix) |
|---|---|---|
| 1. Concurrent double end | The sale moves to `ended` through a conditional update, `ISaleRepository.transitionStatus(id, ["active","scheduled"], "ended")`, which takes the row lock inside the transaction. The loser waits, sees the sale ended, closes nothing and publishes nothing. I used a conditional update rather than a separate `FOR UPDATE` read: it is one statement and needs no new locking read on the sale repository. | `sale-ending.integration.test.ts`, "ends the sale once when two ends race": two `Promise.all` ends against real Postgres with the real transaction runner; one `sale.ended`, one `lot.ended` for the scheduled lot, winner set once. |
| 2. Lot put on the block during the end | Scheduled lots are read with `findByIdForUpdate` and closed only while still `scheduled`. A lot found `active` under the lock throws a private sentinel, which rolls the transaction back (sale row included); the end then settles it via `finalizeActiveLotsPastEnd` and retries, at most 5 times, then returns a 409. This is the review's loop option, and it keeps settlement out of the locking transaction (no self-deadlock on the lot lock). `advanceToLot` now refuses a sale that is not `active` or `scheduled`. I did not make manual end close the saleroom session, which is a wider behaviour change. | Integration, "settles a scheduled lot that goes on the block, and is bid on, while the sale is ending": the activation and bid are injected after the sale lock is taken; the lot ends with its winner and the winning bid is kept. Unit, "will not put a lot on the block of a ended/cancelled sale". |
| 3. Integration test skipped the production branch | The new integration cases build the service with a real `DrizzleTransactionRunner`, an event sink and a lifecycle recorder that count calls. Added the passed-reserve case. | "settles a passed-reserve lot as no sale and clears its winning bid", plus the event counts above. |
| Nit: cancel before wiring check | The settlement wiring is checked before any lot job is cancelled. | Unit, "will not end a sale with lots being bid on when it cannot settle them" now asserts `cancelLotJobs` is not called. |
| Nit: trigger | `finalizeActiveLotsPastEnd` takes an optional `recordTrigger`; manual end passes `onsite_sale_end`. Saleroom `closeSession` is unchanged. | Integration test asserts the `lot.ended` record for the lot being bid on has trigger `onsite_sale_end` and is recorded once. Unit asserts the option is passed. |
| Nit: second full re-read | The per-lot locked read replaces the unlocked re-read of scheduled lots when the production wiring is present. | Covered by the race test. |

### Evidence

- `tsc` (api, types, lot-lifecycle-app, persistence) passes. `biome check` on changed files is clean.
- Every `lint:*` guard in `ci.yml` passes, including `lint:e2e-tags`, `lint:layers`, `lint:deps`, `lint:test-mocks`, `lint:datetime`, `lint:legal-names` and `lint:brand-name`.
- Reverting the two production files in the API service (keeping the new tests): 6 tests fail (both new integration tests, two updated unit tests, two advance-guard tests).
- With the fix: `sale-ending.integration.test.ts` 5/5 against local Postgres 16. API sale, lot, onsite, saleroom and container tests: 63 files, 477 tests pass (`--maxWorkers=2`). `lot-lifecycle-app` passes.
- Full API run: my first attempt hit the 30 minute limit of this environment, so I ran the affected directories instead of the whole suite.
- Failures that are environmental and unrelated: persistence (2 tests) and worker (8 tests) integration tests that need the `api_app` database role (`role "api_app" does not exist`), and 3 worker Zoho image test files that fail to load.

## Final recheck (head 1f1c6ad2)

Independent recheck of `fix/bid-sale-ending` at `1f1c6ad2`. `origin/main` (`4f6c03e4`) is already an ancestor, so no merge was needed and nothing was pushed to the PR branch.

### Findings

| Item | Status | Proof (local revert, never pushed) |
|---|---|---|
| 1. Concurrent double end | **Fixed.** The sale moves to `ended` through a conditional `UPDATE ... WHERE status IN ('active','scheduled')` inside the transaction. That holds the sale row lock until commit. The second end waits on it, gets `false`, and closes and publishes nothing. | Reverting `sale-status-transition.service.ts` to `e325e36c` fails "ends the sale once when two ends race" against real Postgres. |
| 2. Lot put on the block during the end | **Fixed.** Every lot that is not closed is re-read with `findByIdForUpdate`. Only lots still `scheduled` are closed. A lot found `active` rolls the whole transaction back, the sale row included, and is settled through `finalizeActiveLotsPastEnd` before a retry. Activation (`processActivateJob`) also locks the lot and requires `scheduled`. Whichever side takes the lot lock first, the lot is either settled or closed, and is never left active in an ended sale. `advanceToLot` now refuses a sale that is not `active`/`scheduled`. | The same revert fails "settles a scheduled lot that goes on the block, and is bid on, while the sale is ending". Reverting only `saleroom-session-control.service.ts` fails both advance-guard tests (ended and cancelled sale). |
| 3. Integration test skipped the production branch | **Fixed.** The integration cases now use a real `DrizzleTransactionRunner`, an event sink and a lifecycle recorder, and assert the count of each. The passed-reserve case is covered. | Covered by the two reverts above, which fail the integration cases. |
| Nit: cancel before wiring check | Fixed. | The service revert fails "will not end a sale with lots being bid on when it cannot settle them". |
| Nit: trigger | Fixed. Manual end journals `onsite_sale_end`. | Reverting the three `lot-lifecycle-app` files and rebuilding (the API resolves that package from `dist`) fails the race test: `clerk_hammer` was received where `onsite_sale_end` was expected. |
| Nit: second full re-read | Fixed in the production branch by the per-lot locked read. | n/a |

I also checked these and found them correct:
- The sentinel error survives `DrizzleTransactionRunner`. The retry path is what the activation-race test exercises.
- The early return when the sale is already ended still returns `ok` with the current state.
- The retry cap (5) returns a 409 with the sale still `active`. That is safe to retry, because lots already settled stay settled exactly once.

### Not blocking

- Manual end still leaves the saleroom session `live`. The PR author chose this deliberately, and it is now harmless: `advanceToLot` refuses an ended sale, and every lot is closed, so hammer and no-sale do nothing. Closing the session on manual end could be a follow-up.
- In the transactional branch, the lot list inside the transaction is read through the root repository, not the transaction repository. This is correct, because each row is then locked and re-checked. It does use a second pool connection while the transaction is open.

### Evidence

- `tsc`: api, types, persistence, lot-lifecycle-app and worker all pass.
- `biome check .` (root) is clean. `turbo lint` for the affected packages passes, including the API route-DIP and error-status checks.
- Every guard in the static-checks job passes:
  - All 23 `lint:*` guards: admin-capability-drift, bid-public-kit, brand-name, client-boundary, client-copy, compositor, datetime, deps, e2e-portfolio, **e2e-tags**, legal-names, lib-admin-boundaries, route-js-budget, seller-commission, staff-legacy-shell, staff-list-template, staff-route-composition, test-mocks, ui-guardrails, web-barrel-imports, web-guardrails, web-hop-links, z-schema-transform.
  - Layers, the queue registry, `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-exit-criteria`, route DIP coverage and reusable-workflow permissions.
- Tests against local Postgres 16, migrated, with `db:roles` applied, all run with `--maxWorkers=2`:
  - `sale-ending.integration.test.ts`: 5/5.
  - Sale, saleroom, lot-lifecycle, onsite and container suites: 23 files, 136 tests pass.
  - `persistence`: 189 files, 1180 tests pass.
  - **Full API suite:** 790 files, 8105 passed, 1 skipped, 0 failed. The `record-signed-agreement` integration failure from the first review was the missing `api_app` role, and it passes once roles are applied.

Verdict: SHIP

## CI fix

**Cause:** PR #1714 added `DrizzleSaleRepository.transitionStatus(id, from, to)`. The worker store role-contract suite probes every public store method as `worker_app`. With no hand-written probe, it guessed the arguments, and the guessed `from` list never reached the UPDATE. The probe sent no statement, so the "reports the calls that never reached PostgreSQL" guard failed with one unreached call.

**Fix:** Added an `ARGUMENTS` entry in `apps/worker/src/container/worker-store-role-contract.integration.test.ts`: `"DrizzleSaleRepository.transitionStatus": () => [NIL, ["active", "scheduled"], "ended"]`. The probe now runs the UPDATE past the privilege check. `worker_app` already has UPDATE on `sale`, so no grants or migration were needed. The guard is unchanged.

**Verified locally against Postgres 16, as the CI job does:** the worker role-contract, store, and inline-db suites pass (0 unreached), as does the db worker-app-role suite. Worker tsc, biome, and the lint:deps, lint:layers, and admin-capability-drift guards are clean. origin/main was merged into the branch, with no rebase.
