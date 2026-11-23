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

