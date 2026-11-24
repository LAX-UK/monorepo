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
