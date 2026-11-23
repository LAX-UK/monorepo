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
