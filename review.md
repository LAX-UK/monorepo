Verdict: FIX FIRST

# Review of #1691: Zoho catalogue master: full pass backoff and flags out of order

Head reviewed: `6e347d92` (base `55e6c94c`, one commit). This review checks the PR against the two items under "Follow-ups (not blocking; before step 10)" in `review.md` on `review-notes-pr1688-review`.

## What I ran (on the PR head, in a separate worktree)

- `pnpm turbo run typecheck build` for worker, shop-api, shop-admin, persistence, shop-contracts and artwork-register-contracts: 43/43 tasks passed.
- Worker `vitest run --maxWorkers=2 src/integrations/zoho src/container src/scripts`: 846 passed, 422 skipped. The skipped tests are the Postgres integration tests, because there was no database in this run. That includes `recentFullPasses`, `runAttention` and the role-contract probe. The PR says they pass against a local Postgres 16. I did not re-run them.
- shop-api route and review-service tests: 44 passed. shop-admin from-zoho component and view-model tests: 162 passed.
- `biome check` on the touched packages and docs: clean. `lint:deps`, `lint:layers`, `lint:test-mocks`, `lint:datetime`: pass.
- Conflict check with `git merge-tree` against the open PRs:
  - #1690: clean.
  - #1692: conflicts in `docs/integrations/zoho.md` (finding 2).
  - #1689: its conflicts (`0413_rollback.sql`, `_journal.json`) are with `main`, not with this PR. #1691 touches neither file.
- Nothing was run against a real Zoho org.

## What holds

- **Backoff (follow-up 1).**
  - After a triggered full pass fails or stops, the 15-minute checks go back to incremental.
  - Retries come after 1h, 2h, 4h, then at most 8h (`fullPassBackoff`).
  - The count comes from the run table, so a restart doesn't reset it. The nightly pass still runs in full.
  - The alert `zoho_catalogue_full_pass_failing` fires from the second failure in a row. Each waiting check records `fullPassPending`, which Last check shows.
- **No silent drop of the allow-list intent.**
  - `allowlistChangedSinceFullPass` still compares against the last *finished* full live pass, so it stays true until a full pass finishes.
  - Incremental fallbacks never clear it.
  - The test "falls back to incremental … and clears once one finishes" covers this.
- **The failure count resets correctly.** Passes under another list break the count, and a finished pass ends it.
- **The preflight reads the running system.**
  - The worker modes come from `zoho_catalogue_cutover_worker`.
  - shop-api's flag comes from a new read-only, machine-authenticated route that sends `no-store`.
  - `flags_out_of_order` is reported at every step. If no worker is reporting or shop-api can't be read, the preflight exits 1.
  - The step table (7, 9, 10) matches the runbook steps.
- **Everything still defaults off.** No new env flags, no migration, nothing new scheduled. The new route only reads. Field ownership doesn't change: no new writer, and one owner per field is preserved.
- **No duplicated 3a/3b logic.**
  - The backoff reuses `allowlistFingerprint` and `runPass`.
  - The preflight reuses `CUTOVER_WORKER_FRESH_MS` and `DrizzleZohoCutoverWorkerModes` from the cut-over guard.
- **Tests cover the new cases:** backoff counting, the cap, other lists, the fallback/retry/alert/clear cycle, the credit-floor stop, flags out of order (one alert per pass, refusal recorded, watermark held), the notice path, every preflight problem code, and argument parsing.

## Findings

1. **Blocking: misordered flags still hold the watermark indefinitely, so the credit cost grows, the same problem follow-up 1 fixed.**
   - `failed()` still returns `settled: false` for a `print_catalogue_master_is_lax` refusal. So `readModule` pins the watermark one ms before the oldest refused record (`catalogue-sync-service.ts`, the `unsettled` handling in `readModule`).
   - The runbook text in this PR says it outright: "It does not clear by itself".
   - The brief for this review asks that misordered flags "do not hold the watermark forever".
   - The cost:
     - While the flags stay misordered (for example, a weekend with nobody acting on the alert), every 15-minute check re-pages Zoho from the pinned point.
     - The ledger skips re-processing but not the Zoho reads, so the read window and the credits per check grow with every hour.
     - The pass then runs into the credit floor. That is the "spends credits down to the floor through the day" pattern follow-up 1 was about, reached by another route.
   - Suggested fix:
     - Don't count a flags-out-of-order refusal as unsettled for the watermark: leave it out of `unsettled` in `readModule`, and still don't mark the version assessed. The watermark can then move on.
     - The records aren't lost: the nightly full pass reads and processes every record regardless of the watermark (its `assessed` map is empty). The next full pass after shop-api is switched applies them.
     - For a faster catch-up, the pass could record "a full pass is needed" while `flagsOutOfOrder > 0`, the same way the allow-list fingerprint does. The first check after the flags are fixed then runs a full pass, under the same backoff.
     - Optionally, also pin the watermark for the first N checks, or for a bounded time (say 1h), so a quick fix still applies within 15 minutes.
   - Update the runbook paragraph and the test "holds the watermark" to match.

2. **#1692 conflicts in the runbook, cut-over steps 9 and 10.**
   - Both PRs rewrite the same two lines of `docs/integrations/zoho.md`:
     - #1691 adds the preflight and the backoff notes.
     - #1692 adds "Then switch the order mirror's catalogue step live".
   - The resolution is mechanical: keep both additions. Whichever PR merges second must keep the other's sentence in steps 9 and 10.
   - Not blocking, but worth noting so neither sentence is dropped.

3. **The full-pass-failures gauge resets on every check when the allow-list hasn't changed.**
   - Take two failed nightly passes under an unchanged list. `afterFullPassNotFinished` counts them, sets the gauge to 2 and alerts.
   - But the next incremental check goes through the `else if (this.deps.mode === "live")` branch in `runIncremental`, which sets the gauge back to 0 within 15 minutes, though nothing has finished.
   - The runbook says the gauge reads "0 once one finishes".
   - Suggested fix: only zero the gauge when a full pass finishes (the nightly branch already does this), or set it from `fullPassBackoffNow()` in both branches.

4. **Duplicate types and strings (minor).**
   - `PrintCatalogueMaster` is now declared twice:
     - in `apps/shop-api/src/application/edition-runs/zoho-print-catalogue.service.ts` (`"lax" | "zoho"`);
     - in `@auction/artwork-register-contracts` (`PRINT_CATALOGUE_MASTERS`).
   - shop-api's env enum repeats the same literals.
   - The refusal code `print_catalogue_master_is_lax` is a string literal in the shop-api route and a separate constant in the worker (`PRINT_CATALOGUE_MASTER_IS_LAX`).
   - Suggested fix: export the type and the refusal code from the contracts package and use them on both sides, so a rename can't silently break `isFlagsOutOfOrder`.

5. **A crashed full pass is never counted (minor; the PR notes the related overlap as residual risk).**
   - `recentFullPasses` filters out `status = 'running'`.
   - So a full pass whose worker died mid-run, for example on OOM, isn't counted, and the next check starts a full pass straight away.
   - The trigger itself is right (no silent drop). But if the crash repeats, there is no backoff and no alert.
   - Suggested fix: treat a `running` full pass older than a reasonable bound (say 2h) as failed when counting.

6. **The preflight reads one shop-api instance (nit).**
   - `GET …/master` goes through `SHOP_API_INVENTORY_BASE_URL`, so during a rolling deploy it may answer from one instance while another still runs `lax`.
   - Add one line to the runbook: run the preflight after the shop-api rollout has finished. The workers are covered per instance.

## Recommendation

Fix finding 1 (do not pin the watermark on flags-out-of-order refusals, and rely on a full pass to pick the records up) and update its test and runbook paragraph. Findings 3 and 4 are small and worth folding into the same push. Findings 2, 5 and 6 can be follow-ups. Everything else matches the two follow-ups as written.

## Fixes after review

Branch `zoho-catalogue-followups`, now at `228b9cae`. `origin/main` was merged in first (`2cc105af`), with no conflicts. Nothing was run against a real Zoho org.

1. **Blocking: misordered flags held the watermark indefinitely.** Fixed in `c5d4e4eb`.
   - A `print_catalogue_master_is_lax` refusal now holds the watermark only for `FLAGS_OUT_OF_ORDER_HOLD_MS` (1h) after the record's Zoho edit. Within that hour, fixing the flags still applies the record on the next 15-minute check. After it, the watermark moves on, so the read window and the credits per check stop growing.
   - The refused records are never marked assessed. A full pass that met refusals counts as failed for the backoff (`lastStatus: flags_out_of_order`), and `fullPassNeeded` asks for a full pass while the last finished one met refusals. So the full pass is retried after 1, 2, 4 and at most 8 hours (and at night), and the first retry after shop-api is switched applies them.
   - The runbook paragraph "Flags out of order" was rewritten to match, and the old sentence "It does not clear by itself" now refers only to the alert.
   - Tests (`catalogue-sync-service.test.ts`):
     - "lets the watermark move on after the hold window, and the next full pass applies the refused records once the flags are fixed": covers the moved watermark, nothing marked assessed, the next check incremental with `fullPassPending` `flags_out_of_order`, then the retry applying both records and zeroing the gauge.
     - `fullPassBackoff`: "counts a full pass that finished while LAX Shop refused records as failed".
     - The existing test is renamed "… holds the watermark within the hold window …" and still checks the pin for a record edited under an hour ago.
   - All three new tests fail on the PR head and pass with the fix.
2. **#1692 conflicts in the runbook, cut-over steps 9 and 10.** No change here: this is coordination between two open PRs.
   - Re-checked with `git merge-tree` against `feat/zoho-catalogue-master-3c`: still a conflict in `docs/integrations/zoho.md` only.
   - Whichever PR merges second must keep both sentences in steps 9 and 10: the preflight and backoff notes from here, and "Then switch the order mirror's catalogue step live" from #1692.
3. **The full-pass-failures gauge reset on every check under an unchanged list.** Fixed in `c5d4e4eb`.
   - The incremental branch now sets the gauge from `fullPassBackoffNow()`, so only a full pass that finished (with no refusals) zeroes it. The runbook says so.
   - Test: "keeps the failures gauge after failed nightly passes under an unchanged allow-list". After a finished pass and two failed nightly ones, the next incremental check still reads 2. It fails on the PR head.
4. **Duplicate types and strings.** Fixed in `2e24776d`.
   - `PRINT_CATALOGUE_MASTER_IS_LAX` now lives in `@auction/artwork-register-contracts`, next to `PrintCatalogueMaster` and `PRINT_CATALOGUE_MASTERS`. It is typed `satisfies MoveRefusalCode`, so it can't drift from the refusal schema.
   - shop-api's route sends the constant, its `PrintCatalogueMaster` is re-exported from the contracts, and its env enum is `z.enum(PRINT_CATALOGUE_MASTERS)`. The worker's `isFlagsOutOfOrder` imports the same constant, and its local copy is gone.
   - Tests:
     - shop-api route test "sends the shared refusal code, which the worker's client parses as a refusal" (`moveRefusalSchema` → `InventoryPeerRefusedError`).
     - `env.test.ts` "PRINT_CATALOGUE_MASTER defaults to lax and takes exactly the contract's masters".
5. **A crashed full pass was never counted.** Fixed in `37498e02`.
   - A full pass now records its allow-list in `detail` when it starts (`startRun` takes an optional `detail`, and `finishRun` replaces it).
   - `recentFullPasses(mode, limit, abandonedBefore)` lists a run still `running` that started before the bound as `failed` with `detail.abandoned: true`. The worker passes `now − FULL_PASS_ABANDONED_AFTER_MS` (2h).
   - A crash that repeats therefore backs off and alerts. A pass that is really still running is not listed, as before.
   - Tests:
     - Unit: "counts a full pass whose worker died mid-run once it is older than the bound, and backs off". A crash plus a failed retry makes 2 in a row, which alerts and then waits 2h.
     - Unit: `fullPassBackoff` "counts a full pass abandoned while running …".
     - Persistence integration (`recentFullPasses order and filters`): the running pass is listed as failed with its start-time allow-list once it is past the bound.
     - The role-contract probe now passes the third argument.
6. **The preflight reads one shop-api instance (nit).** Fixed in `228b9cae`.
   - The runbook says to run the preflight after shop-api's rollout has finished.
   - The report carries `shopApiNote` saying the same, so the operator sees it in the output too.
   - Test: `cutover-preflight.test.ts` "reminds the operator that shop-api's flag was read from one instance".

### Gates run after the fixes

- `pnpm turbo run typecheck build` for worker, shop-api, shop-admin, persistence, shop-contracts and artwork-register-contracts: 43/43.
- `biome check .`: clean (the same 3 existing warnings, in `staff-ui`).
- `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks`, `lint:staff-legacy-shell`, `lint:brand-name`, `lint:z-schema-transform`, `lint:admin-capability-drift`: pass.
- Tests, all with `--maxWorkers=2`:
  - Worker `src/integrations/zoho src/container src/scripts src/jobs`: 1661 passed.
  - shop-api routes/internal, artwork-register and env: 271 passed.
  - shop-admin from-zoho: 173 passed.
- Local Postgres 16 (migrated, probes seeded, role grants applied, as CI's `worker-role-contract` job does):
  - Persistence `zoho-catalogue-sync.integration.test.ts`: 10 passed.
  - Worker `worker-store-role-contract`, `catalogue-sync`, `catalogue-migration` and `catalogue-live` integration tests: 393 passed.

## Final recheck (head 228b9cae)

Verdict: SHIP

Rechecked PR head `228b9cae` (base `origin/main` `3b8aa2a9`, which the head contains). The PR branch
was not changed. Nothing was run against a real Zoho org. Postgres 16 on a fresh database, migrated,
worker role-contract probes seeded and `db:roles` applied, as CI's `worker-role-contract` job does.
All tests with `--maxWorkers=2`.

### Blocking items, on this head

- **The backoff never silently drops off-list edits.** Holds.
  - `fullPassNeeded` compares the allow-list with the last *finished* full live pass, and is also
    true while that pass met flags-out-of-order refusals. Incremental fallbacks never clear it.
  - During the backoff the 15-minute checks run incremental and record `fullPassPending`; the
    triggered full pass runs again at `retryAt` (1h, 2h, 4h, capped at 8h), and the nightly pass
    still reads every record regardless of the watermark.
  - A failed, credit-floor-stopped, refused or abandoned (`running` > 2h) full pass counts as
    failed; only a full pass that finished with no refusals ends the count and zeroes the gauge.
    Incremental checks under an unchanged list no longer reset the gauge.
  - Tests: "falls back to incremental checks, retries with a doubling wait, alerts from the second
    failure and clears once one finishes", "counts a full pass stopped at the credit floor as
    failed, and the nightly pass still runs in full", "counts a full pass whose worker died mid-run…",
    "keeps the failures gauge after failed nightly passes…", and the `fullPassBackoff` unit cases.
- **Flags-out-of-order state and alert.** Holds, and the review's blocker (finding 1) is fixed.
  - A `print_catalogue_master_is_lax` refusal is `apply_failed` with `detail.refusal`, is never
    marked assessed, is counted in `detail.flagsOutOfOrder`, sets
    `auction_worker_zoho_catalogue_flags_out_of_order`, and alerts
    `zoho_catalogue_flags_out_of_order` once per pass, notice or re-check job (no per-record
    `zoho_catalogue_apply_failed`).
  - The watermark is held only for `FLAGS_OUT_OF_ORDER_HOLD_MS` (1h) after the record's Zoho edit,
    then moves on, so the read window no longer grows. The records are picked up by the next full
    pass: a full pass that met refusals counts as failed and is retried under the backoff, and the
    nightly pass reads everything.
  - Shared code and type: `PRINT_CATALOGUE_MASTER_IS_LAX`, `PrintCatalogueMaster` and
    `PRINT_CATALOGUE_MASTERS` come from `@auction/artwork-register-contracts` on both sides.
  - Last check shows both notices (`catalogueRunNotices`).
- **The preflight really checks both apps.** Holds.
  - Workers: the modes each running worker reported in the last 5 minutes
    (`zoho_catalogue_cutover_worker`, `DrizzleZohoCutoverWorkerModes`); none reporting is
    `no_worker_reporting`.
  - shop-api: `GET /internal/inventory/zoho-print-catalogue/master` over the inventory machine
    credential (`no-store`, 503 until configured, 401 on a wrong credential); unreadable or
    unconfigured is `shop_api_unreadable`. The shell's environment is never read for the flags.
  - Exit 1 on any problem; the report and the runbook say to run it after shop-api's rollout.

### Not blocking

- Stale wording after `c5d4e4eb`: `cutover-preflight.ts` still says, in its doc comment (line 59)
  and in the `flags_out_of_order` message (line 91), that the watermark "stays where it is" / "holds
  until shop-api is switched". Since the fix it holds for an hour, then the next full pass applies
  the records. The runbook paragraph is correct. Worth a one-line follow-up so the operator-facing
  message matches.
- Finding 2 (runbook conflict with #1692 in cut-over steps 9 and 10) still applies to whichever PR
  merges second. `git merge-tree` of this head with #1689's head is clean.

### Commands run on this head

| Check | Result |
| --- | --- |
| `turbo build typecheck` worker, shop-api, shop-admin, persistence, shop-contracts, artwork-register-contracts | 43/43 |
| Biome on the 27 changed files | clean |
| Repo lints (ui-guardrails, client-boundary, admin-capability-drift, layers, lib-admin-boundaries, staff-legacy-shell, datetime, z-schema-transform, brand-name, test-mocks, deps) | all pass |
| Worker `src/integrations/zoho src/container src/scripts src/jobs` (with Postgres) | 1661/1661 |
| Worker `worker-store-role-contract` + `src/integrations/zoho/catalogue` (Postgres, as `worker_app`) | 535/535 |
| Persistence `zoho-catalogue-sync.integration.test.ts` | 10/10 |
| shop-api `src/routes/internal`, `src/application/artwork-register`, `env.test.ts` (with Postgres) | 315/315 |
| shop-admin `src/components/from-zoho`, `src/server/domain/zoho*` | 265/265 |
| CI on `228b9cae` | all green (`ci-result`, `test`, `worker-role-contract`, `browser-gates`, builds); `art-browser-gates` skipped by path filter |
