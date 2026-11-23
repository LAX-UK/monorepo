Verdict: FIX FIRST

# Review: PR #1646 — Zoho catalogue master: migration, group mirror shadow and rollback (PR 3a)

Reviewed head `cef4cc01` (branch `zoho-catalogue-master-migration`) against `origin/main` `dde38e4e`, checked against
`docs/design/zoho-catalogue-master.md` section 8 row 3 and sections 3.3, 4.1–4.4. This review did not change the PR branch.

Owner priorities used as the bar: one owner per field, no conflicts between LAX and Zoho, always in sync, easy staff UX,
and no data loss.

## Summary

The pure classifier (`classifyMigrationRun` in `@auction/artwork-register-contracts`) is careful. It reuses PR 1's
`deriveRunRef`, `ledgerMirrorKey`, `printCodeForOriginal`, `runRoleFromZoho` and `skuOfferRefusal`, and PR 2's Zoho field
readers (`zohoValue`). Zoho-owned fields are only filled when blank. LAX-owned fields are written when they differ.
`LAX_Run_Ref` is never re-derived. The open conversion has its own class, and the legacy 70/30 split becomes 0/70/30.
Defaults are safe: both scripts default to the dry run, the shadow defaults to `follow` and nothing is scheduled. The
migration number, journal, rollback and grants are all correct.

Three problems hit the owner's "no data loss" and "no conflicts" priorities directly, and adversarial tests confirm
them. **The rollback cannot be trusted after an apply that fails part-way**, and **the apply's main safety guard can be
passed by accident**. Fix these before merging.

## Findings

1. **Blocking: the revert ignores every run whose apply line has an error, even when Zoho was already written for that
   run. The open conversion's original values are then lost for good.**
   `restorationsOf` (`catalogue-revert-service.ts`) skips any outcome where `outcome.error` is set. `applyLine` sets
   `error` when *any* later step fails, such as the ledger upsert or the register link, after the `Print_Products` write
   has already blanked `Total_Edition_Quantity` and the allocations. The retry apply then finds those fields blank, so
   it does not write them and does not record their "before" values. No outcome the revert reads ever holds the
   pre-apply values, so:
   - the revert does not restore them;
   - `checkMismatches` does not check them, so it reports 0 for that run;
   - the dry run does not list them.

   Adversarial test A2 (below): the ledger write of the open run is refused once, then a retry apply runs.
   `restorationsOf` returns `[]` for the run, where `Total_Edition_Quantity 40 / 0 / 28 / 12` was expected. This is
   exactly the "revert after partial apply" case. Only the re-mirror (LAX's counts *now*) would cover it, and silently.
   Fix: decide what to restore from `applied.printRun` / `applied.ledger` (what was actually written), not from
   `!outcome.error`. Add a test where a partial apply, then a retry, then a revert restores the exact pre-apply values
   and the check covers them.

2. **Blocking: the apply's "before" values exist only in memory until every run has been written. A crash, a lost DB
   connection or a killed process after the Zoho writes loses them.**
   `apply()` builds `outcomes` for every run and calls `report.record(...)` once, after the loop. Zoho is written run by
   run inside the loop. If the process dies, or `record` itself throws (for example a dropped DB connection), Zoho has
   been changed for N runs and nothing in `zoho_catalogue_migration_outcome` holds the values those writes replaced.
   The `fail()` summary keeps only the error text, and the log line holds counts only. The revert then has nothing to
   restore. Adversarial test A3: `report.record` throws once on the apply. Zoho's open run is converted, and
   `restorationsOf(...)` is empty.
   Fix: write ahead. Record each run's line, with its planned `printRunBefore` / `ledgerBefore`, *before* its Zoho
   write, then update it with the applied result after the write (the store already upserts per `(run_id, subject)`).
   Together with finding 1, the revert can then rely on "planned and possibly written" lines. `stateOf` already tells
   `to_restore` apart from `already_restored` by reading Zoho now, so restoring from a line whose write never happened
   is harmless.

3. **Blocking: the apply's "group mirror is in shadow" guard reads the script's own environment, not the running
   worker's. A default environment passes it.**
   `groupMirrorWritesToZoho(env)` uses the script process's `ZOHO_FULFILMENT_MIRROR_MODE` /
   `ZOHO_PRINT_GROUP_MIRROR_MODE`. `ZOHO_FULFILMENT_MIRROR_MODE` defaults to `off`, and the script forces `live` only
   for the org check (`{ ...env, ZOHO_FULFILMENT_MIRROR_MODE: "live" }`). So an operator who runs
   `zoho:catalogue-master-migrate --apply` from a shell without the fulfilment mode, or who sets
   `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` inline but never restarts the worker, passes the guard. The worker's live
   group mirror then writes `Total_Edition_Quantity` and the allocations back over the open conversion at the next sale
   or listing edit: exactly the LAX/Zoho conflict that 4.3 step 3 exists to prevent (test A6:
   `groupMirrorWritesToZoho({ off, follow }) === false`). The revert's `groupMirrorLive` guard has the same weakness in
   reverse: the revert passes while the worker is still in shadow, so later sales stop reaching `Print_Products`.
   Fix: check evidence from the running worker, not the operator's shell. For example:
   - the worker records its effective group-mirror mode at start-up in a row the scripts read; or
   - the apply refuses when any `zoho_fulfilment` group delivery was handled `succeeded` after the latest shadow start,
     and requires the latest handled group deliveries to be `skipped`/`dry_run`.

   At minimum, refuse unless `ZOHO_FULFILMENT_MIRROR_MODE=live` *and* `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run` are both set
   explicitly, so a missing variable cannot read as "safe". Update the runbook step 3/5 wording to match.

4. **Should fix: a second migrate cycle restores stale values.** `restorationsOf` keeps "the value before the *first*
   apply that wrote it" across *all* `migrate_apply` runs ever recorded. After apply, revert, a re-mirror that changes
   the counts, apply again and revert again, the second revert writes the first cycle's values and checks against them
   (test A7: it expected 41, the count before the second apply, and got 40). Limit the restorations to applies after
   the latest finished `revert_apply`, or key them by apply run.

5. **Should fix: `Frames_Offered` is derived by a second rule that disagrees with the order mirror's SKU frame.**
   `framesOfListing` (`drizzle-migration-lax-reader.ts`) ignores the listing's own frame code (`print_frame`, such as
   `FRB`) when the framing mode is `framed_only` or `framed_by_artist`. `frameCodeOf` (`plan-order.ts`), which builds
   the SKUs actually sold, uses that code whatever the mode. A framed-by-artist listing with `print_frame = FRB`
   therefore sells `…-FRB-…` SKUs, but the migration seeds an empty `Frames_Offered`. The run reads `blocked`
   (`frames_not_coded`), which refuses the whole apply, and its sold SKUs read `sku_outside_offer`. Derive the offered
   frames from the same rule as `frameCodeOf` (one shared helper), as the "reuse, no duplicated rules" bar asks.
   Separately, the report should tell staff what to do for `frames_not_coded` (set a frame code on the listing), because
   one such run blocks the whole cut-over.

6. **Should fix: `toMigrationZohoRun` copies PR 2's `toCataloguePrintRun` field by field** (`crm-catalogue-migration-zoho.ts`,
   19 shared fields), and `MIGRATION_PRINT_RUN_FIELDS` repeats `CATALOGUE_COQL` fields. Compose the two instead
   (`{ ...toCataloguePrintRun(row), proofs…, LAX_* }`), so a change to how PR 2 reads a field cannot make the
   migration's matching disagree with the inbound sync's.

7. **Should fix: there is no lock against two applies, or an apply and a revert, at once.** Each is a manual command,
   but nothing stops two operators (or a re-run while the first is still paging Zoho) from planning from the same state
   and writing concurrently. Take a `pg_advisory_lock` (or refuse when a `running` row of
   `migrate_apply`/`revert_apply` exists) for the duration of an apply.

8. **Should fix: a `lax_only` main run whose ledger already exists is not settled by one apply** (test A8 fails). On create, `applyLine`
   recomputes the ledger write with `migrationLedgerPlan(..., null)`, which drops null fields. For an open run whose
   orphan ledger holds `Total_Edition`, the stale value is never blanked, so the verify shows `matched_open_convert`
   until a second apply. `ledgerBefore` (from the plan) also no longer matches what was written. Pass `ctx.ledger`
   through instead of `null`. This is rare: it needs a `Print_Products` record deleted in Zoho while its ledger stays.

9. **Nit: `matched` can carry writes.** A sale during the freeze moves `LAX_*` limits, so the verify reads "every run
   `matched`" while there are writes pending. The docs mention this ("refreshes LAX-owned limits"). Consider counting
   "matched with LAX-owned refresh" in the summary so `verified: true` cannot hide a pending write.

10. **Nit: during the shadow, deliveries skip with the reason `dry_run`, the same as a mirror that is fully in
    `dry_run`.** A distinct reason such as `shadow_zoho_master` would let Sync health and the badge tell "cut-over
    shadow" apart from "mirror not switched on".

## Checks against the row and sections

| Item | Result |
| --- | --- |
| Dry run writes nothing (Zoho, register, deliveries) | OK (unit and integration tests) |
| Apply, apply again: nothing written; verify shows only `matched` | OK (test A1, plus a third apply) |
| Open conversion 70/30 → 0/70/30, numbered fields and ledger `Total_Edition` blanked, nothing re-divided | OK |
| `matched` / `matched_fill` / `matched_open_convert` / `lax_only` outcomes | OK for the designed cases; see 5 and 8 (A8) |
| Records changed between dry run and apply | OK: the apply re-plans. A Zoho edit makes it `matched_differs` and the apply is refused, writing nothing (A4); a new LAX run is classified afresh (A5) |
| Group mirror shadowed to `dry_run` during migration | Shadow implemented and tested; **the guard can be passed by accident (3)** |
| Revert restores exactly | **No** after a partial apply (1) or a lost report write (2); stale on a second cycle (4). OK on the clean path, and idempotent |
| Defaults stay off / dry run | OK (`--dry-run` default, `ZOHO_PRINT_GROUP_MIRROR_MODE=follow`, nothing scheduled) |
| Superseded deliveries closed (4.4) and badge / skip-reason contract | OK |
| Reuse of PR 1 contracts and PR 2 reader | Mostly; see 5 and 6 |
| Security | OK: no secrets logged (logs carry ids, counts and Zoho error text); CSV escapes formula cells; COQL values escaped; the worker gets column-only reads of proofs and framing offers (no prices or names) |

## Migration, grants and probes (run here)

- Numbering: `0412` follows `origin/main`'s newest `0411_zoho_catalogue_sync`. Journal `idx 404`, `when 1813838400000`,
  appended last. The PR merges cleanly into current `origin/main`.
- `pnpm --filter @auction/db db:migrate` and `db:roles` on a fresh Postgres 16: OK. `verify-migration-pairs.mjs`: OK.
- Rollback on a separate fresh DB: `0412_rollback.sql` drops both tables and the journal row, and a re-migrate
  re-creates them.
- Probes:
  - `worker_app`: INSERT, UPDATE and SELECT on both tables succeed; DELETE is denied; SELECT on `shop_artwork.proofs_kept_*`
    succeeds; `select *` on `shop_framing_option` is denied (column grants only).
  - `shop_app` and `api_app`: SELECT and INSERT are denied on both tables.

## Commands run (all at `cef4cc01`)

- `pnpm install --frozen-lockfile`; `pnpm turbo run build --filter=@auction/worker... --filter=@auction/shop-api...`
  (33/33 tasks).
- `tsc --noEmit`: worker, artwork-register-contracts, persistence, types, db, shop-api. All clean.
- `biome check` on the 54 changed TS/JSON files: clean. `lint:deps`, `lint:datetime`, `lint:test-mocks`: pass.
  `lint:layers`: no violations in the repo. Its only output came from an unrelated local agent worktree under
  `.claude/`, which is not part of the PR.
- `vitest run --maxWorkers=2`:
  - artwork-register-contracts: 681 tests passed.
  - worker `src/integrations/zoho`, `src/scripts` and the container role contracts: 92 files, 1290 tests, all passed,
    including `catalogue-migration.integration.test.ts` against Postgres as `worker_app` and
    `worker-store-role-contract` (355 tests).
  - worker `src/projectors`, `src/lib`: 252 tests passed.
  - types: 340 tests passed. persistence: 1180 tests passed.
  - shop-api `application/zoho-mirror`: 63 tests passed.
  - db: 1519 tests passed, 2 failed (`migration-0257`, `migration-0261` rollback tests) on the shared database. Both pass,
    together with `migration-0412-zoho-catalogue-migration.test.ts` (7), on a freshly migrated database. This matches the
    PR's note, and neither failure comes from this change.
- Adversarial tests written for this review: `review-pr1646/adversarial.review.test.ts` on this branch. Copy it into
  `apps/worker/src/integrations/zoho/catalogue/migration/` to run it.
  - **Pass:** A1 (apply twice, then a third apply: no writes, verified), A4 (Zoho changed between dry run and apply:
    refused, no writes), A5 (LAX changed between dry run and apply: classified afresh).
  - **Confirm a defect:** A6 (finding 3). **Fail:** A2 (finding 1), A3 (finding 2), A7 (finding 4), A8 (finding 8).

## What to do

Fix 1–3 (each is small: decide restorations from `applied.*`, record each line before and after its write, and check
the running worker's mode), add A2/A3/A7-style tests to the PR's suite, and preferably 4, 5 and 7 in the same pass.
Everything else can follow.

## Fixes after review

Fixed on 23 Nov 2026 on `zoho-catalogue-master-migration`, in one commit on top of `cef4cc01` (`821ec03f`). There was no rebase and no force push. All ten findings are fixed, and the review's adversarial cases are now part of the PR's own suite.

### What changed, by finding

1. **Revert after a partial apply (blocking): fixed.** The revert no longer decides what to restore from report lines. It reads the apply's write-ahead journal (finding 2), and every journalled write counts, whatever happened to the rest of its run.
   - This covers a ledger refused after the run was converted, a register error, and a crash before the report line.
   - The journal tracks write state per field: `planned`, then `written`, or `failed` with Zoho's error.
   - `restorationsOf` returns each field's write state (`written`, `unknown`, `failed`) with its value from before the cycle's first apply.
   - If a write Zoho refused is followed by a retry that lands, the value from before the retry is the one restored.
   - A field whose write failed and which Zoho has changed since is `never_written`. That is Zoho's own edit, so it is left alone and not counted in `checkMismatches`.
2. **"Before" values durable before any Zoho write (blocking): fixed, write ahead.** New table `zoho_catalogue_migration_journal` (in 0412) holds one row per run, listing, target and field.
   - Each row has Zoho's value before the write and the planned value. It is committed by `journalPlanned` before the write is sent.
   - After Zoho answers, `journalSettled` marks the row `written`, or `failed`. A created record gets its id at that point.
   - A crash between the two steps leaves the row `planned`. The revert then reads Zoho: if Zoho still holds the "before" value, nothing is restored; if it holds the blank, it is restored.
   - A failure to settle is logged, not fatal. The row stays `planned`, which is safe.
   - Each run's report line is now recorded as soon as that run is written, not once at the end.
3. **Shadow guard reads the running system (blocking): fixed.** Each worker now reports, from the projector loop that delivers the group events, the modes it actually runs with, once a minute. They go to the new table `zoho_catalogue_cutover_worker` (`CutoverModeReporter`):
   - the print group mirror's effective mode: `off`, `dry_run`, `shadow` or `live`;
   - the fulfilment mode;
   - `ZOHO_PRINT_CATALOGUE_MODE`.

   `cutoverGuardRefusal` reads the instances seen in the last 5 minutes:
   - **Apply:** refused unless every instance reports `shadow`. With no fresh instance, it is refused too, so a missing report can never read as safe.
   - **Revert:** refused unless every instance reports `live` and none has the catalogue mode `live`.

   The script's own environment is no longer read for either guard, and `groupMirrorWritesToZoho(env)` is removed. The apply also re-checks the guard before each run's writes: a worker restarted out of the shadow mid-apply stops it ("Stopped part-way", `failed`, superseded deliveries not closed). The runbook, steps 3 and 5 and the rollback, now says to wait until every instance reports.
4. **Stale restorations across cycles: fixed.** `journalOfCurrentCycle` returns only the applies that wrote since the latest finished revert apply that started before the newest of them.
   - A second migrate and revert cycle restores the values from before its own apply. The A7 case, with 41, passes.
   - A revert run twice in a row still sees its own cycle and reports `already_restored`, so it stays idempotent.
5. **`Frames_Offered` uses the order mirror's rule: fixed.**
   - `catalogueFrameSkuCode` and `listingFrameSkuCode` now live in `@auction/artwork-register-contracts` (`print-sku.ts`, next to PR 1's SKU contracts).
   - Both the order mirror's `frameCodeOf` and the migration's `framesOfListing` call them. The old `FRAMING_FRAME` map and `catalogueFrameCode` in `plan-order.ts` are gone.
   - A framed-by-artist listing with `print_frame = FRB` now offers `FRB`. It is no longer `blocked`, and its sold `…-FRB-…` SKUs are no longer `sku_outside_offer`.
   - A `framed_only` listing still never offers `UNF`.
   - New `MIGRATION_BLOCK_ACTIONS`: every blocked line carries `detail.actions`, telling staff what to do. For `frames_not_coded` that is "Set a frame code (UNF, FRB, FRW or FRN) on the listing's print frame, or offer a catalogue frame".
6. **Reuse PR 2's reader: fixed.**
   - `toMigrationZohoRun` is now `{ ...toCataloguePrintRun(row) without modifiedAt, proofs, LAX_* }`.
   - `MIGRATION_PRINT_RUN_FIELDS` is built from PR 2's exported `CATALOGUE_PRINT_RUN_FIELDS` plus the migration's own fields.
7. **Concurrency lock: fixed.** `DrizzleZohoCutoverLock` takes a session `pg_try_advisory_lock` on its own pool connection, the same pattern as `DrizzleZohoListingLock`.
   - The apply and the revert apply hold it for their whole run. A second one is refused at once, writing nothing ("Another apply or revert apply … is running").
   - Postgres frees the lock if the process dies.
   - Holding the lock, a new run marks any run a dead process left `running` as `failed` (`abandonRunning`). Its journal is kept.
8. **`lax_only` main run with an existing ledger: fixed.** On create, the ledger is planned against the ledger Zoho already holds (`line.ledger`, kept from `plan()`), not `null`.
   - The stale `Total_Edition` is blanked in the same apply, and its "before" value is journalled, so a revert puts it back.
   - `ledgerBefore` in the line is what was actually written. The A8 case passes.
9. **`matched` with writes: fixed.**
   - New summary count `matchedWithLaxRefresh`, and `detail.laxRefresh` on the line.
   - `verified` is now false while any `matched` run still carries a write of LAX-owned fields.
10. **Distinct shadow skip reason: fixed.**
    - New `GROUP_MIRROR_SKIP.shadowZohoMaster` (`shadow_zoho_master`). The print group mirror has a `shadow` mode, and `printGroupMirrorMode` returns it for fulfilment `live` with `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`.
    - A mirror that is fully in `dry_run` still skips with `dry_run`.
    - LAX Admin's badge reads `shadow_zoho_master` as nothing to send, like `superseded_by_zoho_master`. It is covered by the badge test and the skip-reason contract test.

### Adversarial tests added (in `catalogue-migration-service.test.ts`, "the cut-over under failure")

- An apply twice, then a third time: the later applies write nothing, and the verify passes with `matchedWithLaxRefresh` 0.
- A revert after a partial apply (the open run converted, its ledger refused, then retried) restores 40 / 0 / 28 / 12 and the ledger's 40, with `checkMismatches` 0.
- The report line is lost after the Zoho write: the journal still holds the "before" values, and the revert restores them.
- **A crash between the journal and the write** (journal committed, request never sent, answer not recorded): the row stays `planned`, and the revert puts nothing over Zoho.
- A crash after the write lands but before its answer is recorded: the revert reads Zoho and restores.
- A refused write followed by a Zoho edit: the edit is `never_written` and left alone.
- A refused write, a Zoho edit, then a retry that lands: the value from before the retry is restored.
- A process that dies mid-apply: its run stays `running`. The next apply marks it `failed`, finishes, and the revert restores the values from before the first apply.
- **A concurrent apply is blocked:**
  - under a held lock, the apply and the revert apply are both refused and nothing is written;
  - two applies started together give one `finished` and one `refused`.
- The worker leaves the shadow mid-apply: the apply stops after the first run, and superseded deliveries are not closed.
- A second cycle restores the values from before its own apply (41).
- A `lax_only` open main run with an existing ledger is settled by one apply. Its ledger's "before" is journalled.
- A `matched` run with a LAX refresh is reported, and keeps `verified` false until it is applied.

Also new:
- `cutover-guard.test.ts`: no fresh report, the wrong mode, an old instance still in the window, revert with the catalogue live.
- `cutover-mode-reporter.test.ts`: once a minute, and a failed report never stops the loop.
- Frame-rule tests in contracts and in `framesOfListing`.
- `MIGRATION_BLOCK_ACTIONS` covers every block.

The Postgres integration test, run as `worker_app`, now proves the real advisory lock (a nested apply is refused) and the real mode reports (refused with no report, then with `live`, applied with `shadow`). It also proves the journal rows (`before_value`, `state = written`), and that the revert is refused while the worker is still in the shadow.

### Migration 0412, journal order, rollback, grants and probes

- **Numbering:** `0412` is still next after `origin/main`'s newest, `0411_zoho_catalogue_sync`, at `8b8c310a`. The journal is unchanged: `idx 404`, `when 1813838400000`, last. 0412 is unmerged, so the two new tables were added to it rather than to a new migration.
- **New tables:**
  - `zoho_catalogue_migration_journal`: unique per run, listing, target kind and field; check constraints on state and target kind; a ledger always has its key; values are JSON objects.
  - `zoho_catalogue_cutover_worker`: group mode checked against `off`, `dry_run`, `shadow` and `live`.
- **Rollback:** `0412_rollback.sql` drops all four tables and the journal row. On the local Postgres 16: rollback left 0 tables, a re-migrate restored 4, and `db:roles` re-applied.
- **Grants:** `WORKER_ZOHO_CATALOGUE_MIGRATION_TABLES` now lists all four, with `worker_app` INSERT, SELECT and UPDATE and never DELETE. All four are in `API_DENY_TABLES`, and `shop_app` has no access.
- **Probes:**
  - `worker-app-role`, `shop-app-role` and `api-app-role` contracts pass.
  - `worker-store-role-contract` passes, with the new methods (`journalPlanned`, `journalSettled`, `journalOfCurrentCycle`, `abandonRunning`, `DrizzleZohoCutoverWorkerModes.report` and `seenSince`) and a probe that `worker_app` takes and frees the cutover advisory lock and that a second holder is refused. "not proven" is 0 of 351.
  - `verify-migration-pairs.mjs`: OK.

### Gates (local Postgres 16, freshly migrated, with `db:roles`)

| Check | Result |
|---|---|
| `pnpm turbo run build --filter=@auction/worker... --filter=@auction/shop-api...` | 33 of 33 tasks pass |
| `tsc --noEmit`: worker, artwork-register-contracts, persistence, types, db, shop-api | clean |
| `biome check` on the 63 changed TS/JSON files | clean |
| `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` | pass |
| artwork-register-contracts `vitest run --maxWorkers=2` | 684 tests pass |
| worker `vitest run --maxWorkers=2`, full suite, with Postgres as `worker_app` | 3,175 pass. 1 file fails: `crm-deal-naming-reader.integration.test.ts`, in its own seed (`shop_order_line_target_xor`). This is the pre-existing failure noted in the PR, untouched by the change |
| worker migration folder alone, after the last change (the before value from a refused-then-retried write) | 36 pass, and the Postgres integration test passes as `worker_app` |
| `catalogue-migration.integration.test.ts`, `worker-store-role-contract`, `worker-role-contract` (as `worker_app`) | 520 pass, "not proven" 0 |
| persistence | 1,177 pass |
| types | 340 pass |
| shop-api `application/zoho-mirror` | 64 pass |
| db: `migration-0412` and the `worker_app`, `shop_app` and `api_app` role contracts | pass |
| db, full suite on the shared database | 7 fail, all in files this PR does not touch: `migration-0257`, `migration-0261`, `migration-0386` and `backfill-collection-reminder-keys`. Each passes on a freshly migrated database (5, 3, 3 and 7 tests). They fail from leftover data and the 0412 rollback round-trip on the shared database |

- Head after the fixes: `821ec03f`. It still merges cleanly into `origin/main` (`8b8c310a`).
- Not done here: the sandbox steps, as before. The runbook in `docs/integrations/zoho.md` and `.env.example` are updated for the running-worker check, the journal, the lock and the new skip reason.


## Final recheck
Verdict: FIX FIRST

Rechecked head `821ec03f` on 23 Nov 2026, against `origin/main` `1edf444b`. This recheck did not change the PR branch. I read the code for each finding, not only the notes above.

The three blockers are fixed, with tests, and my own tests confirm it. One new adversarial test fails: a narrow gap left in the fix for finding 4. The rule for this recheck is that every adversarial test must pass, so the verdict is FIX FIRST. The fix is small, and nothing else stands in the way.

### Findings, checked in the code

| # | Finding | Result |
| --- | --- | --- |
| 1 | Revert after a partial apply | OK. `restorationsOf` reads the journal, not the report lines, so a run whose later step failed still counts. The PR's test and my F4 (register link throws after the Zoho write, then retry, then revert) restore 40 / 0 / 28 / 12 and the ledger's 40, with `checkMismatches` 0. |
| 2 | "Before" values durable before any Zoho write | OK. `journal()` awaits `journalPlanned`, which writes through the pool with no transaction around it, so it commits before `send()` runs. My Postgres test P3 reads the journal from a second connection at the moment of the Zoho call: the four rows are there, `planned`, with Zoho's values before the write. A failed settle is logged only, and the row stays `planned`. |
| 2a | `planned` semantics | OK. The revert reads Zoho. If Zoho holds the "before" value, nothing is written (`already_restored`). If it holds the blank, the value is restored. If it holds a third value, the field is `zoho_edited_since_apply`: the dry run lists it and the apply overwrites it. That matches design 4.3 (Zoho edits are listed, then overwritten), and the re-mirror writes these numbered fields from LAX anyway. A `failed` row with a third value is left alone (`never_written`). |
| 3 | Guard reads the running worker | OK. `cutoverGuard` reads only `zoho_catalogue_cutover_worker` rows seen in the last 5 minutes. The scripts never pass their own env to it. No fresh row means refused. Apply needs every fresh instance in `shadow`. Revert needs every fresh instance `live` and none with the catalogue `live`. The worker reports from the projector loop's heartbeat, once a minute. |
| 7 | Lock | OK. `pg_try_advisory_lock(hashtext('zoho_catalogue_cutover'))` is a session lock on its own pool connection. It is unlocked in `finally`, and the connection is destroyed on error. The key string is used nowhere else in the repo. The other session keys are different strings or large bigints. |
| 4 | Stale values on a second cycle | Mostly. The clean second cycle restores 41. **Gap:** see "What remains". |
| 5 | `Frames_Offered` rule | OK. `listingFrameSkuCode` and `catalogueFrameSkuCode` in contracts are used by both `plan-order.ts` and `framesOfListing`. Blocked lines carry `detail.actions`. |
| 6 | Reuse PR 2's reader | OK. `toMigrationZohoRun` spreads `toCataloguePrintRun`, and the fields are built from `CATALOGUE_PRINT_RUN_FIELDS`. |
| 8 | `lax_only` run with an existing ledger | OK. On create, the ledger is planned against `line.ledger`. |
| 9 | `matched` with writes | OK. `matchedWithLaxRefresh` is counted, and `verified` is false while it is above 0. |
| 10 | Shadow skip reason | OK. `shadow_zoho_master` is used by the mirror, the badge and the contract test. |

### My adversarial tests

These are in `review-pr1646/final-recheck.adversarial.test.ts` (unit tests, using the PR's fakes) and `review-pr1646/final-recheck.adversarial.integration.test.ts` (Postgres, as `worker_app`). Copy them into `apps/worker/src/integrations/zoho/catalogue/migration/` to run them.

| Test | Result |
| --- | --- |
| F1 Every Zoho write (update, create, ledger) comes after its journal rows, which are `planned` and hold the "before" values | pass |
| F2 Crash just after `journalPlanned` (journal committed, Zoho never called, nothing more reaches the DB); then revert | pass: no write to the run, `to_restore` 0, Zoho unchanged |
| F3 Zoho write lands, then the settle and the report line fail and the process dies; then revert | pass: 5 restored, exact values, check 0 |
| F4 Partial apply (register throws after the Zoho write), retry, revert | pass |
| F5 Staff edit after a `planned` row whose write never left | pass: listed as `zoho_edited_since_apply`, as designed |
| F6 Staff edit after a refused write | pass: left alone, check ignores it |
| F7 Second cycle, run and ledger at 41 | pass |
| F8 Revert twice | pass: no writes, `already_restored` 5 |
| **F9 A revert that ends `failed` (one re-mirror refused), then a new apply, then a revert** | **fail: restores 40 (the first cycle's value), not 41** |
| F10 Lock held: apply and revert refused | pass: no Zoho writes, no journal rows, no register link |
| F11 Guard: missing, stale (5 min + 1 ms), mixed shadow and live, `dry_run`, `off`; revert cases | pass |
| F12 Worker modes: only fulfilment `live` with group `dry_run` reports `shadow`; the defaults report `off` | pass |
| P1 Postgres: no report, stale shadow report, then shadow and live instances together | pass: refused, nothing written or journalled |
| P2 Postgres: lock held by another connection | pass: refused, no writes, no journal rows. Freed when that session ends, and released after the apply |
| P3 Postgres: journal committed and visible to another connection at send time; crash; revert | pass: revert writes nothing to the run |

Result: 14 of 15 pass. F9 fails.

### What remains (why FIX FIRST)

- **Finding 4, one gap.** `journalOfCurrentCycle` ends a cycle only at a revert apply with status `finished`. A revert apply ends `failed` whenever any re-mirror or restore line has an error, even when every restore landed. If the operator then applies again and reverts, the new revert reads both cycles. It restores, and checks against, the first cycle's values (F9: 40, not 41). In production the re-mirror then writes LAX's counts over the main runs. So the likely result is a false `checkMismatches`, not lost data. It is still the stale-value problem finding 4 was about.
- **Fix:** end the cycle at the last revert apply whose restore step completed without error, whatever happened to the re-mirror. For example, record `restoreErrors` in the summary and match on `finished`, or on `failed` with `restoreErrors = 0`. Alternatively, refuse a new apply while the latest revert apply is `failed`. Add F9 to the PR's suite. Either way, the runbook should say to run a failed revert again until it finishes.
- Not a blocker: `persistence` `consignor-agreement.integration.test.ts` ("one of two replaces … win") failed once in the full run and passed 3 of 3 on its own. It is a race test this PR does not touch.

### Migration, grants and probes (run here, local Postgres 16 on a scratch port)

- **Numbering:** `origin/main` still ends at `0411_zoho_catalogue_sync` (idx 403, when `1813752000000`), with no 0412. The PR's `0412` is idx 404, when `1813838400000`, and is last. `git merge-tree` against `1edf444b`: clean.
- **Fresh database:** `db:migrate`, the worker probe seed and `db:roles`: OK.
- **Rollback round-trip on a second fresh database:** before, 4 tables and 1 journal row. `0412_rollback.sql` dropped all four and deleted the row, and left the `zoho_catalogue_sync*` tables. Re-migrate and `db:roles` restored 4 tables, with the same grants.
- **psql probes on both databases:**
  - `worker_app`: SELECT, INSERT and UPDATE succeed on all four tables. DELETE and TRUNCATE are denied.
  - `shop_app` and `api_app`: SELECT, INSERT, UPDATE and DELETE are denied on all four.
  - `worker_app` can read `shop_framing_option` (id, frame, status), `shop_framing_edition_offer` and `proofs_kept_*` by column. `select *` on `shop_framing_option` is denied.
  - Check constraints refuse a ledger row with no ref and an unknown group mode.
  - `worker_app` can take the cut-over advisory lock.
- **`verify-migration-pairs.mjs`:** "Verified 21 executable migration pairs".

### Commands run (all at `821ec03f`)

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`; `turbo run build --filter=@auction/worker... --filter=@auction/shop-api...` | OK, 33 of 33 tasks |
| `tsc --noEmit`: worker, artwork-register-contracts, persistence, types, db, shop-api | clean |
| `biome check` on the 63 changed TS/JSON files | clean |
| `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` | pass |
| worker `vitest --maxWorkers=2 src/integrations/zoho src/scripts src/container`, with Postgres as `worker_app` | 100 files, 1,361 pass. Includes `catalogue-migration.integration` (4), `worker-store-role-contract` (362, "not proven" 0 of 351) and `worker-role-contract` (154, 0 of 151) |
| worker `src/projectors src/lib` | 252 pass |
| artwork-register-contracts | 684 pass |
| types | 340 pass |
| persistence | 1,187 pass, 1 flaky (see above) |
| shop-api `application/zoho-mirror` | 64 pass |
| db: `migration-0412` and the `worker_app`, `shop_app` and `api_app` role contracts | 112 pass |

### CI

All 41 check runs on `821ec03f` have finished, and all are green. `build` passed at 21:32 and `browser-gates` at 21:36 UTC. `ci-result` passed, and `art-browser-gates` was skipped (path filter).

## Fixes after final recheck

Pushed to `zoho-catalogue-master-migration` as `213bdf4d` (normal commit on top of `821ec03f`). This fixes the one gap under "What remains".

- **The cycle ends when the put-back completes.** The revert apply now records `restoreErrors` in its run summary: the number of step 1 put-back writes that Zoho refused or that threw. It is also recorded when a later step throws after step 1 has run. `journalOfCurrentCycle` (store SQL and in-memory fixture) ends a cycle at the last revert apply that is either `finished`, or `failed` with `restoreErrors` = 0 (a JSON number). A failed revert with restore errors does not end a cycle. Neither does one that died or was abandoned, since its summary has no `restoreErrors`. The rule is in one place in the worker, `revertRestoreCompleted`, and the SQL mirrors it.
- **A new apply waits for an unfinished revert.** While it holds the lock and after the guard check, `migrate --apply` reads the latest revert apply that ran. It uses `latestRun("revert_apply", { ran: true })`, which skips refused runs. If that revert did not complete its put-back, the apply is refused and writes nothing: no Zoho writes and no journal rows. The message names the run and its restore-error count, and says to run `zoho:catalogue-master-revert --apply` again until it finishes. A revert refused by the guard or the lock counts for nothing either way.
- **Tests** (`catalogue-migration-service.test.ts`, "the cut-over under failure"):
  - The reviewer's F9 scenario: a revert that ends `failed` because one re-mirror was refused, with `restoreErrors` 0, then a new apply and a revert. The second revert restores 41, not 40, and `checkMismatches` is 0.
  - A put-back write that throws gives `restoreErrors` 1. The next apply is refused and writes nothing. It is still refused after a guard-refused revert. The revert run again finishes, the values from before the apply are back, and the apply then runs.
- **Runbook** (`docs/integrations/zoho.md`): a failed revert apply is run again until it finishes. The doc explains what `restoreErrors` 0 means and that the apply refuses while the last revert's put-back has errors. This is covered in the revert section, the apply section, step 5 and the rollback.
- **Migration numbering:** unchanged. `origin/main` (`1edf444b`) still ends at 0411, 0412 is last, and `git merge-tree` is clean.

### Checks run (at `213bdf4d`)

| Check | Result |
| --- | --- |
| `turbo run build --filter=@auction/worker... --filter=@auction/shop-api...` | 33 of 33 |
| `tsc --noEmit` worker, persistence | clean |
| `biome check` on the changed files | clean |
| `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` | pass |
| worker `vitest --maxWorkers=2 src/integrations/zoho src/scripts src/container` | 92 files, 815 pass (integration files skipped without a DB, then run below) |
| Local Postgres 16, fresh DB, `db:migrate`, probe seed, `db:roles`; as `worker_app`: `catalogue-migration.integration`, `worker-store-role-contract`, `worker-role-contract` | 520 pass |
| Reviewer's `final-recheck.adversarial.test.ts` (copied in, not committed) | 12 of 12, F9 included |
| Reviewer's `final-recheck.adversarial.integration.test.ts` (copied in, not committed) | 3 of 3 |
| Throwaway Postgres check of the new SQL (as `worker_app`): `restoreErrors` 1 or only `error` leaves the cycle open; `restoreErrors` 0 closes it; `latestRun(..., { ran: true })` skips a refused run | pass |

## Final recheck 2
Verdict: SHIP

Rechecked head `213bdf4d` on 23 Nov 2026 (confirmed with `git ls-remote`: `refs/pull/1646/head` is still `213bdf4d`), against `origin/main` `d44b4c2d`. This recheck did not change the PR branch. I read the diff `821ec03f..213bdf4d` line by line (7 files: the two services, the in-memory fixture, the store, the report interface, the tests and `docs/integrations/zoho.md`).

The revert-cycle gap from "## Final recheck" is closed. All of my adversarial tests pass, the reviewer's earlier ones (F1 to F12, P1 to P3) still pass, nothing else regressed, the migration is still numbered last, and CI is green.

### The fix, checked in the code

- **One rule, in two places that agree.** `revertRestoreCompleted` (worker) says a revert apply put everything back when it is `finished`, or `failed` with `summary.restoreErrors === 0`. The store's `journalOfCurrentCycle` SQL uses the same test: `status = 'finished'`, or `status = 'failed'` with `jsonb_typeof(summary -> 'restoreErrors') = 'number'` and the value 0. The in-memory fixture calls `revertRestoreCompleted`. A revert that is still `running`, was `refused`, was abandoned (its summary is overwritten with only `error`) or threw before step 1 ended (no `restoreErrors`) never closes a cycle.
- **`restoreErrors` is recorded when it matters.** It is set right after step 1 (the count of put-back lines with an error) and goes into the summary on both the normal finish and the `catch` path. So a re-mirror that throws after a clean put-back still records `restoreErrors: 0`.
- **A new apply waits.** `applyLocked` calls `unfinishedRevert()` after the guard, still holding the lock and before any journal row or Zoho write. It reads `latestRun("revert_apply", { ran: true })`, which skips `refused` runs in both the SQL (`ne(status, 'refused')`) and the fixture. Dry-run reverts are a different step, so they never count. A revert left `running` by a dead process is marked `failed` by `abandonRunning` first, and is then refused as unfinished.
- **Together these make the cycle end at the last revert.** An apply cannot start after a revert that did not put everything back, so the last completed revert before the latest apply is always the last revert before it. `journalOfCurrentCycle` therefore always reads only the newest cycle's journal.

### My adversarial tests (all pass)

Files: `review-pr1646/recheck2.adversarial.test.ts` (unit tests, using the PR's fakes, with **one clock shared by the apply and the revert**, so run start times are strictly ordered as in production) and `review-pr1646/recheck2.adversarial.integration.test.ts` (Postgres, as `worker_app`, against the store's real SQL; it truncates the three report tables, so run it on its own on a scratch database). Copy them into `apps/worker/src/integrations/zoho/catalogue/migration/` to run them.

| Test | Result |
| --- | --- |
| G1 Revert with a put-back error (`restoreErrors` 1), then apply: refused, no Zoho writes, no journal rows. Clean re-revert, apply, count moved to 41, revert | pass: 41 restored, `checkMismatches` 0 |
| G2 The reviewer's F9, with one shared clock: revert `failed` only in the re-mirror, then a new cycle | pass: 41 |
| G3 Two clean reverts in a row, then a new cycle | pass: the second revert reports `already_restored`, and the new cycle restores 41 |
| G4 Clean revert, then a later revert with a put-back error: the latest revert is the one that counts | pass: apply refused, then allowed after a clean re-run |
| G5 Revert throws while reading Zoho in step 1 (no `restoreErrors` recorded) | pass: apply refused ("status failed"), then allowed after a clean re-run |
| G6 Clean put-back, then the re-mirror *throws* (the `catch` path) | pass: `failed` with `restoreErrors` 0, cycle closed, next cycle restores 41 |
| G7 A revert left `running` (dead process), then apply | pass: marked `failed`, apply refused, and the message names the run |
| G8 Revert and apply run concurrently (revert paused inside its re-mirror) | pass: apply refused by the lock, no writes, no journal rows; the revert then finishes |
| G9 A guard-refused revert after a clean one | pass: ignored, the apply runs |
| G10 A revert with a put-back error, then a dry-run revert | pass: the dry run does not count, and the apply stays refused |
| S1 (SQL) `restoreErrors` 1 does not close the cycle; a later clean revert does | pass |
| S2 (SQL) `failed` with only `error`, `restoreErrors` as the string `"0"`, or a `refused` run with 0: none closes the cycle. `failed` with the number 0 does | pass |
| S3 (SQL) A revert still `running` does not close the cycle | pass |
| S4 (SQL) `latestRun({ ran: true })` skips a refused revert; without the option, the refused one is returned | pass |
| S5 (SQL) Reverts after the latest apply do not move the cycle (a re-run reads the same cycle) | pass |
| Reviewer's `final-recheck.adversarial.test.ts` (F1 to F12) | 12 of 12 |
| Reviewer's `final-recheck.adversarial.integration.test.ts` (P1 to P3) | 3 of 3 |

**Mutation checks** (local and temporary, reverted afterwards). Disabling the `unfinishedRevert()` call fails G1, G4, G5, G7, G10 and the PR's "keeps the cycle open" test. Making `revertRestoreCompleted` accept only `finished` fails G2, G6 and the PR's F9 test. So both halves of the fix are load-bearing, and the tests can catch a regression in either.

**F9 in the PR's suite:** `catalogue-migration-service.test.ts` › "the cut-over under failure" › "a revert that put everything back but ended failed (a re-mirror refused) closes the cycle…" exists and passes, as does "a revert whose put-back write failed keeps the cycle open…".

Non-blocking notes:
- In the PR's unit tests, the apply and the revert each use their own `ticking()` clock, both starting at `NOW`. So run start times can tie or interleave in a way production cannot. The tests still pass, and G2 repeats F9 with one shared clock, so nothing is hidden. A shared clock would make the tests more faithful.
- `catalogue-migration.integration.test.ts` reads the cycle across the whole shared database. It failed once when I ran my truncating scratch integration file in parallel with it. It passes alone (twice) and in the full suite without that file. This was caused by my scratch file, not the PR. CI runs it without such a neighbour.

### Runbook

`docs/integrations/zoho.md` matches the code. The apply paragraph lists the new refusal. The revert section defines the cycle as running "since the last revert apply that put everything back". A new paragraph explains `restoreErrors` (0 closes the cycle even when the revert ends `failed`; above 0, or a revert that died, keeps it open, and the apply is refused). It also says a guard- or lock-refused revert does not count, and that re-running is safe (`already_restored`). Step 5 and the rollback both say to run a failed revert apply again until it finishes.

### Migration numbering

- `origin/main` `d44b4c2d`: its newest migration is still `0411_zoho_catalogue_sync` (journal idx 403, when `1813752000000`), with 403 entries. The 6 commits since `c57ff8ea` touch no file under `packages/db/drizzle`.
- PR: `0412_zoho_catalogue_migration` is idx 404, when `1813838400000`, and is last. `git merge-tree --write-tree origin/main 213bdf4d`: clean.
- Fresh local Postgres 16 (scratch port 55437): `db:migrate`, `seed-worker-role-contract-probes.ts` and `db:roles`: OK.
- Rollback round-trip on a second fresh database: before, 4 tables and 404 journal rows. `0412_rollback.sql` dropped all 4 tables and the journal row, left the `zoho_catalogue_sync*` tables, and took the count to 403. Re-migrate and `db:roles` brought back 4 tables and 404 rows. `worker_app` has INSERT and UPDATE but no DELETE. `shop_app` and `api_app` have no SELECT.
- `scripts/ci/verify-migration-pairs.mjs`: "Verified 21 executable migration pairs."

### Commands run (all at `213bdf4d`)

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile`; `turbo run build --filter=@auction/worker... --filter=@auction/shop-api...` | 33 of 33 |
| `tsc --noEmit`: worker, persistence, artwork-register-contracts, types, db, shop-api | clean |
| `biome check` on the 62 changed TS/JSON files (vs `origin/main`) | clean |
| `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` | pass |
| worker `vitest --maxWorkers=2 src/integrations/zoho src/scripts src/container`, with Postgres as `worker_app` and `WORKER_ROLE_CONTRACT_REQUIRED=true` | 100 PR files and 1,363 tests pass, plus my and the reviewer's unit scratch files (22). Includes `catalogue-migration.integration`, `worker-store-role-contract` and `worker-role-contract` |
| worker `src/projectors src/lib` | 252 pass (2 skipped) |
| artwork-register-contracts | 684 pass |
| types | 340 pass |
| persistence (fresh database, `--no-file-parallelism`) | 1,169 pass, 19 skipped, 0 fail. With `--maxWorkers=2` on a shared database, the artwork-register and stock-location integration files collide over truncates. This is caused by the test harness, not the PR |
| shop-api `application/zoho-mirror` | 64 pass |
| db: `migration-0412`, plus the `worker_app`, `shop_app` and `api_app` role contracts (with all role URLs) | 112 pass |

### CI

All 41 check runs on `213bdf4d` have completed: 40 `success` and `art-browser-gates` `skipped` (path filter). `build` passed at 22:27, `browser-gates` at 22:32 and `ci-result` at 22:28 UTC. The legacy combined-status API has no statuses, so it reads "pending" with a count of 0; the checks are all in check runs.
