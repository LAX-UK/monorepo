Verdict: SHIP

# Review of PR #1616: Zoho catalogue master, inbound print sync (dry run)

Reviewed head `c9a532b2` against `main` at `58fb1d22` (PR 1 contracts, #1611). The yardstick is the
PR 2 row of section 8 of `docs/design/zoho-catalogue-master.md`, plus sections 2.5, 3.1, 3.3 and 10.2.

## What was run

All on a fresh Postgres 16 database with Redis, on the PR head.

- `pnpm --filter @auction/db db:migrate`, then the worker role-contract probe seed, then `db:roles`:
  all passed. 0410 follows 0409, journal idx 402, and `when` goes up.
- `packages/db`: `worker-app-role`, `migrate-roles`, `migration-0410-zoho-catalogue-sync`: 128 passed.
- `apps/worker` (`--maxWorkers=2`), run as `worker_app` with `WORKER_ROLE_CONTRACT_REQUIRED=true`:
  the catalogue folder, the integration test included and not skipped,
  `worker-store-role-contract.integration` (342), `process-inbound-webhook-event`,
  `register-webhook-worker.catalogue`: 415 passed. Then `integrations/zoho/artwork`, `container` and
  `workers`: 958 passed.
- `apps/api` zoho tests: 83 passed. `packages/queues`: 7. `packages/persistence` zoho-catalogue-sync
  (integration included): 5. `apps/shop-api` (artwork-register-review and zoho): 416 passed, 66
  skipped (Postgres-gated tests that are not part of this change). `apps/shop-admin` catalogue
  check: 6 passed.
- `turbo typecheck lint` for worker, api, shop-api, shop-admin, db, persistence, queues and
  shop-contracts: passed. `biome check` on the changed files: clean. `lint:deps`, `lint:layers`,
  `lint:test-mocks`, `lint:datetime`, `lint:client-boundary` and `lint:brand-name`: ok.
- `turbo build` for worker, api, shop-api and shop-admin: passed.
- **Dry-run write probe (mine, separate from the PR's snapshot test).** I set `log_statement=mod`
  on `worker_app` and ran the nightly dry-run integration test. The only statements `worker_app`
  sent that change data were `insert into zoho_catalogue_sync_outcome` (2),
  `insert into zoho_catalogue_sync_run` (1), `update zoho_catalogue_sync_run` (1) and
  `insert into zoho_catalogue_sync_state` (2). Nothing went to the register, LAX Shop or any other
  catalogue table. On the Zoho side, the reader depends only on `CrmCoqlQuery.queryCoql` (a
  read-only interface). No write method is reachable from `ZohoCatalogueSyncService`.
- **Paging probe (mine, a scratch test I deleted afterwards).** I faked COQL with 401
  `Print_Products` and changed record #5 between page 1 and page 2. `printRunsModifiedSince` never
  returned record #200. See finding 1.

## What matches the PR 2 row

- **COQL reader.** `CoqlZohoCatalogueMasterReader` reads `Print_Products` (the fields of 1.3) and
  `Products` (with `Collection_Code`). It is read-only, and pages longer than Zoho's 2,000-offset
  limit restart from the last time reached.
- **Print notice route.** `/webhooks/zoho/print-products` has its own secret
  (`ZOHO_PRINT_PRODUCTS_WEBHOOK_SECRET`, at least 32 characters; unset, it answers 503 and stores
  nothing) and its own rate limit in `app.ts`. It refuses a future `modifiedTime` (more than 5
  minutes of skew), requires `modifiedTime`, and validates the id (`^\d{5,25}$`). The event key is
  hashed from record id and modified time, so a retried delivery is stored once and two saves are
  two notices.
- **Artworks route.** It gets the same treatment: a rate limit, a required `modifiedTime` and future
  times refused. The parsing is shared (`readNoticeModifiedTime`), not copied.
- **Secret handling.** The secret is compared with `timingSafeEqual` (the length check before it
  only reveals the length; this is the existing helper). No secret is logged, and the body is not
  logged either.
- **Schedules.** The 15-minute incremental check and the 02:30 Europe/London nightly pass both have
  a per-module watermark (`GREATEST`, so it never moves back). Repeatables are removed again when
  the mode is `off`.
- **Credit floor.** The floor is configurable (default 20% of the allowance) and checked before and
  after each page. Notices are not limited by it. It logs an alert and sets a gauge. The design 2.5
  alerts are all there: holds, oldest hold, drift and reconcile lag.
- **Outcome table and Last check.** `zoho_catalogue_sync_outcome` and `_run` are shown in Last
  check, using staff-ui kit parts (`StatGrid`, `StatusBadge`, `EmptyState`), with clear wording and
  credit-floor and scope-missing states.
- **Mode and allowlist.** `ZOHO_PRINT_CATALOGUE_MODE` is `off`, `dry_run` or `live`, default `off`.
  `live` runs as `dry_run` and logs that it does (`catalogueSyncModeFor`; the service type has no
  live member at all). `ZOHO_PRINT_CATALOGUE_ALLOWLIST` is validated as Zoho ids. Turning the mode on
  without OAuth or `WEBHOOK_EVENTS_PROCESS` is refused at startup.
- **Originals intake.** A blank `Reference_Stock_Code` gives `create` /
  `would_issue_stock_code`, with the next code from `nextStockCode`. Numbers stay distinct within a
  pass. A typed code on a new Product gives the `stock_code_typed` hold from `productHolds`. Both
  are covered against real Postgres.
- **PR 1 contracts are reused.** The PR uses `printRunHolds`, `productHolds`, `deletedPrintRunHolds`,
  `runRefFor`, `printCodeForOriginal`, `ledgerMirrorKey`, `runRoleFromZoho`, `editionTypeFromZoho`,
  `nextStockCode` and `parseStockCode`. No hold rule is written a second time (two small
  duplications are noted below).
- **Grants.** `worker_app` gets INSERT, SELECT and UPDATE on the three tables (no DELETE), plus
  column-level SELECT on the shop listing. `shop_app` can read; `api_app` is denied. The store has
  role-contract probes, and the integration test is added to the CI role-contract job.
- **Docs.** `docs/integrations/zoho.md` has a full section with the sandbox steps.
  `.env.example` and `.env.production.example` are updated.

## Findings

1. **Blocking: the incremental check can miss records, so the "no gap at the boundary" requirement
   is not met.** `catalogueModifiedSinceQuery` reads with `order by Modified_Time limit <offset>,
   200`, and `ZohoCatalogueSyncService.readModule` then moves the watermark to the newest
   `Modified_Time` read. Two things can skip a record:
   - **Offset paging over a set that is changing.** When staff save a record already read while the
     pass is between pages, that record moves to the end of the order and every later record shifts
     back by one. The next `offset` then steps over one record. That record's `Modified_Time` is
     older than the newest one read, so the watermark passes it, and only the next nightly pass
     (itself using offset paging) can find it. My probe reproduces this: 401 runs, one save between
     pages, record #200 never returned. The order also has no tiebreak, and Zoho times are to the
     second, so rows with the same time can come back in a different order on each page.
   - **Strict `>` against a watermark of the newest time read.** A record saved later in the same
     second as the newest record read (or one Zoho's COQL index has not yet caught up with) has
     `Modified_Time` equal to the watermark. The next `Modified_Time > watermark` never returns it.

   In dry run this only makes the report incomplete. But this reader and watermark are exactly what
   PR 3 will apply live, and the owner's priority is that the two systems are always in sync. Fix it
   here:
   - Page by key, not by offset: `where Modified_Time >= '<cursor>' order by Modified_Time, id`,
     with the cursor at the last time reached, skipping `(id, Modified_Time)` pairs already seen.
   - Read with an overlap: `Modified_Time >= watermark - <a small window>`, or cap the stored
     watermark at the pass start time minus that window. The overlap then makes each record's
     processing idempotent per `(module, record id, Modified_Time)`; see finding 2.
   - Add a test that saves a record between pages, and one with a record at the watermark's exact
     second.

2. **Should fix: double processing is only idempotent per run, not per `Modified_Time`.** Outcomes
   have a unique key on `(run_id, module, zoho_record_id)`. A notice is keyed by its event key
   (record and modified time), which is correct. But the incremental and nightly passes are new
   runs each time, and after an early stop the watermark goes back 1 second. So the same
   `(record, Modified_Time)` is assessed and recorded again by each pass that overlaps (and by the
   notice). In dry run this only repeats rows. For the live path (PR 3) and for the overlap that
   finding 1 needs, skip a record whose `(module, zoho_record_id, zoho_modified_at)` was already
   assessed. For example, keep the last assessed `zoho_modified_at` per record, or add a unique index
   on that triple for passes.

3. **Should fix: a run deleted in Zoho is only reported by chance.** `deletedRun` runs only when a
   print notice's record is no longer found when it is read. The `LAX print notice` rule is
   "Created or Edited", so Zoho sends no notice for a deletion, and neither pass looks for runs
   that have disappeared. As a result, the design 3.1 row "Record deleted in Zoho … hold, nothing
   deleted in LAX" (`run_deleted_with_sales`) can almost never occur. The nightly pass should
   compare the register's `kind = 'print'` rows (keyed by `Print_Products` id) with the ids it read.
   If this is deliberately left to PR 3, say so in `zoho.md`. Also, `deletedRun` always looks up the
   *main* listing (`role: "main"`, size and paper null), so a deleted companion run is judged on the
   main run's sales.

4. **Should fix: a stock-code (identity) conflict on an existing original is reported as "Would be
   updated".** `assessOriginal` maps `decideArtworkOutcome`'s `conflict` to `update` with reason
   `null`. So when Zoho's `Reference_Stock_Code` differs from LAX's, Last check counts it under
   "Would be updated" and in the nightly drift. Design 3.1 says an identity code changed in Zoho is
   never applied ("Keep LAX's" conflict card), so the dry run overstates what LAX would change.
   Report it as a hold, or at least with a distinct reason (for example `identity_code_conflict`)
   that Last check labels.

5. **Should fix: rollout risk from requiring `modifiedTime` on the existing artworks route.**
   Before this PR the docs called `modifiedTime` optional, and the code grouped notices without it
   by minute. After deploy, a production Zoho workflow that leaves it out gets `400` on every save,
   and Zoho does not retry, so the notices are lost until the nightly pass. Add a pre-deploy step to
   `zoho.md` or the PR: check that the live `LAX artwork notice` workflow sends `modifiedTime`. A
   query on recent `webhook_event` rows with source `zoho_artwork` whose
   `payload->'routing'->>'modifiedTime'` is null is enough. Separately,
   `ZohoArtworkNoticeRouting.modifiedTime` is still optional in `packages/queues`, along with its
   per-minute fallback. Now that the API always sets it, make it required so the type matches the
   rule (stored legacy rows can keep the fallback in the worker).

6. **Should fix: the outcome table has no retention.** The nightly pass writes one row per
   `Products` and `Print_Products` record every night. `worker_app` has no DELETE, and nothing
   purges old rows, so the table grows without limit while the dry run is on (and later in live).
   Add a retention purge (for example, keep the last N nightly runs and 30 days of incremental and
   notice runs), run by a role that has DELETE, or note it as a PR 3 task in the docs.

7. **Nit: Last check's reason labels do not use the contracts' list.** `REASON_LABEL` in
   `apps/shop-admin/src/server/domain/zoho-catalogue-check.vm.ts` is a `Record<string, string>`, and
   unknown reasons fall back to "Another reason". It already lacks `item_type_locked` and
   `restricted_material` from `HOLD_REASONS`. Type the hold part as `Record<HoldReason, string>`
   (from `@auction/artwork-register-contracts`) so a new hold reason fails the typecheck instead of
   showing staff a vague label.

8. **Nit: `LAX_Sync_Issue` text is built by hand.** `assessOriginal` and `assessPrintRun` build
   `detail.laxSyncIssue` with `holds.map((h) => h.message).join("\n")` instead of the PR 1 contract
   `laxSyncIssue(holds)`, which also removes duplicates. Use the contract so the dry run shows
   exactly what PR 3 will write.

9. **Nit: the nightly figures are capped.** `reportPass` counts holds and drift from
   `listForRun(runId, 10_000)`. With more records than that, the nightly alert and gauges undercount.
   Count in SQL (as `summarise` and `latestRun` already do).

10. **Nit: the scheduled passes share the inbound webhook queue.** The incremental and nightly
    passes run on `webhook-events` (concurrency 1). A long nightly pass, or a slow incremental one
    during the day, delays Stripe, Postmark and Xero webhook processing while it runs. The artwork
    nightly check already does this, but this PR adds a job every 15 minutes. Consider a separate
    queue, or at least note it.

11. **Nit: rate limit and bulk edits.** Both notice routes take 120 requests a minute per client
    address. A Zoho mass update of more than 120 runs from one Zoho egress IP gets `429` for the
    rest, and Zoho does not retry. The incremental check covers this, once finding 1 is fixed. Add a
    line to `zoho.md` saying so.

12. **Nit: the rate-limit test reads `app.ts` as text.** "Zoho notice routes are rate-limited"
    asserts on the source string of `app.ts`, so it breaks on a harmless reformat. Better to build
    the app and check for a 429.

13. **Nit: the reconcile-lag gauge resets on restart.** `auction_worker_zoho_catalogue_last_incremental_success_timestamp_seconds`
    is 0 after a restart until the next finished check. An alert written as `time() - gauge > 3600`
    fires falsely during that time. Seed the gauge from `lastFinishedIncrementalAt` at startup.

## Summary

The PR is well structured. The pure assessors use the PR 1 contracts, the readers and store sit
behind ports, the mode is `off` by default, live cannot be reached, and nothing is written outside
the PR's own three tables (proved by test and by my statement-log probe). Grants, probes and the
migration are in order, and lint, typecheck, tests and build all pass. The blocker is the
incremental reader's paging and watermark boundary (finding 1), which I reproduced. This reader is
what PR 3 will apply live, so it should be fixed, together with per-`Modified_Time` idempotency
(finding 2), before merging. Findings 3 to 6 are small and can go in the same change.

## Fixes after review

Fixed on `feat/zoho-catalogue-print-sync-dry-run`:

- `a5f35787` merges `origin/main` at `94d7865b`. The PR conflicted with main.
- `f3b540b5` fixes the findings.

All 13 findings are addressed (the brief named 1 to 12; 13 was cheap, so it is fixed too).

### Merge with main and migration number

Main now has its own `0410_open_edition_collector_share` (#1589), so this PR's migration is now
**0411**:

- `0411_zoho_catalogue_sync.sql` and `0411_rollback.sql`.
- Journal idx 403, `when` 1813752000000, after main's idx 402.
- The rollback deletes the history row by the new `when`. Before this fix it named the old one,
  so it would have removed the wrong row.
- The migration test reads that value from the journal now, so a renumber cannot get it wrong
  again.

The migration had not been released, so it was amended rather than followed by a second one. It
adds `zoho_catalogue_sync_record` (see 2 and 3) and an index on `zoho_catalogue_sync_run.started_at`
for the purge. I tested the rollback on Postgres 16: it drops the four tables and the history row,
and `db:migrate` plus `db:roles` then put everything back.

### Findings

1. **Blocking, fixed: no gap at the boundary.** The reader now uses keyed paging instead of offset
   paging:
   - Query: `where Modified_Time >= '<last second reached>' order by Modified_Time asc, id asc
     limit 0, 200`, starting again from the last second of each page. That second's records come
     back again and are dropped, keyed by `(id, Modified_Time)`.
   - A record saved while the pass reads moves to a later time and is read again there. Nothing
     can step past an offset any more.
   - If more than a page shares one second, the reader reads that second by id
     (`Modified_Time = '<s>' order by id`, offset up to 2,000), then continues with `>`.
   - The incremental check reads from **watermark minus 5 minutes** (`CATALOGUE_WATERMARK_OVERLAP_MS`).
   - The watermark moves only forward, to the newest `Modified_Time` actually processed. A pass that
     stops early keeps what it processed (the old "minus 1 s" rule is gone, because the overlap
     covers it).

   New reader tests run against a fake Zoho that filters, sorts by time and then id, and pages
   exactly like COQL:
   - Your probe: 401 runs, record #5 saved between pages. All 401 are returned, plus #5's new
     version.
   - 450 records in one second, then one more: 451 returned, no duplicates.
   - A record in the exact second the read starts from is returned.

2. **Fixed: idempotency per record and `Modified_Time` across runs.** The new
   `zoho_catalogue_sync_record` table has one row per `(mode, module, Zoho id)`. It keeps the newest
   `Modified_Time` assessed, last seen, gone at, and the run's facts.
   - The incremental check and both notice types skip a version already assessed. The overlap and a
     notice for a save the check already read cost a read, not a second outcome. A newer save is
     assessed, and the assessed time only moves forward (`GREATEST`).
   - The nightly pass deliberately assesses every record, because LAX's side (sales, listing) can
     drift without a Zoho edit. This is documented in `zoho.md`.
   - Unit tests cover the overlap repeat, a newer save, a notice after a pass, and the nightly
     re-assessment.

3. **Fixed: deleted runs found deterministically.** Every pass marks the records it reads as seen.
   After a nightly pass that read `Print_Products` to the end:
   - Each run that was seen before but not in this pass is confirmed once with Zoho by id. At most
     200 are checked a night; above that it logs `zoho_catalogue_deleted_backlog`.
   - A run Zoho still has (saved mid-pass) is marked seen. Otherwise it is marked gone.
   - A gone run is judged on **its own** listing, from the original, role, size and paper last read.
     So a companion is judged on the companion's sales. The old fallback to the register's main run
     is used only when no facts exist, and `detail.listingFrom` records which one was used.
   - With sales it is a `run_deleted_with_sales` hold every night until the run is seen again (no
     further Zoho read). Without sales it is reported once as `not_found_in_zoho`.
   - A pass that stopped early never looks for deletions.
   - Limitation, documented: a run deleted before the first nightly pass was never seen, so it is
     not reported.

4. **Fixed: an identity conflict is a hold.**
   - New `HOLD_REASONS` entry `identity_code_conflict` in `@auction/artwork-register-contracts`.
     `productHolds` raises it when `Reference_Stock_Code` differs from the code LAX issued. Its
     message says LAX keeps the code.
   - `assessOriginal` also maps any remaining `conflict` from `decideArtworkOutcome` to that hold,
     never to `update`.
   - Contract test and assessor test added. Last check labels it "Stock code changed in Zoho (LAX
     keeps its own)".

5. **Fixed: safe rollout of the required `modifiedTime` on the artworks route.**
   - New API setting `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME`, `accept_missing` (default) or `required`.
   - With `accept_missing` (the transition window), a notice without the field is stored under the
     old per-minute key and logs `{ alert: "zoho_artwork_notice_missing_modified_time", productId }`.
     The secret and body are never logged.
   - With `required`, a missing field gets `400`. An invalid or future time gets `400` in both modes.
     A value that is present but not text is now "invalid", not "missing".
   - `zoho.md` has the rollout steps, including your `webhook_event` query (with a 7-day window),
     the switch, the rollback, and when the flag and the fallback can be removed.
   - `ZohoArtworkNoticeRouting.modifiedTime` stays optional during the window. Its doc comment says
     it becomes required once the flag is removed. This deliberately departs from your second
     suggestion, because the transition window needs the optional field.
   - The print-products route requires the field from day one, since no workflow sends it yet.
   - Both modes are tested.

6. **Fixed: retention.**
   - New daily job `zoho-catalogue-retention` at 04:15 London.
   - It deletes outcome rows older than **30 days** and pass rows older than **90 days**, in batches
     of 5,000, at most 100 batches a run.
   - The newest pass of each kind and its outcomes are always kept, so Last check never goes blank.
   - The watermarks and the record ledger are bounded by the catalogue's size and never purged.
   - `worker_app` gets DELETE on `zoho_catalogue_sync_outcome` and `zoho_catalogue_sync_run` only
     (`WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES`). The role contract, the migration test and the
     integration test check that state and the ledger stay undeletable.
   - The store has a Postgres test with batch size 1. It checks what is purged and what is kept, and
     that a second run purges nothing.

7. **Fixed: labels come from the contracts.**
   - The hold labels are a `Record<HoldReason, string>` (type-only import, so nothing reaches the
     client bundle). All 28 reasons are labelled, including `item_type_locked`,
     `restricted_material` and `identity_code_conflict`.
   - Skip and create reasons have their own typed map.
   - Unknown names fall back safely (`Object.hasOwn`).
   - shop-admin now depends on the contracts package. The lockfile change is the 3-line importer
     entry only.

8. **Fixed.** `assessOriginal`, `assessPrintRun` and the deleted-run hold use the contracts'
   `laxSyncIssue(holds)`.

9. **Fixed: uncapped nightly figures.** `reportPass` uses the new `passFigures(runId)`. It counts
   per module and outcome in SQL, with the oldest hold, so the old `listForRun(…, 10_000)` cap is
   gone. There is a Postgres test.

10. **Fixed: separate queue.** The incremental check, the nightly pass and the purge run on a new
    `zoho-catalogue-sync` queue (platform-cron registry, concurrency 1, no heartbeat key because it
    is off by default, Sentry cron monitors kept).
    - With the mode off, nothing is scheduled and leftover repeatables are removed.
    - The webhook worker has no catalogue jobs any more.
    - A test confirms they are not on `webhook-events`.

11. **Fixed: rate limit suited to bulk edits.** The three Zoho notice routes use
    `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE` (default 600, at least 60), per address and per route,
    through the exported `registerZohoNoticeRateLimits`, which `app.ts` uses. `zoho.md` explains that
    a mass update past the budget gets `429`, which Zoho does not retry, and that the 15-minute
    check reads those records (now gap-free).

12. **Fixed: behavioural rate-limit test.** The test calls the same `registerZohoNoticeRateLimits`
    with an in-memory store and a budget of 2, then mounts the real Zoho routes.
    - Each route gives 401, 401, then 429 with `Retry-After: 60`, and nothing is stored.
    - Each route has its own budget.
    - No test reads source text any more.
    - Building the full `createApp` was not practical, because no api test has a container for it.

13. **Fixed.** `seedGauges()` sets the last-success gauge from `lastFinishedIncrementalAt` at worker
    start-up. Tested.

### What was run (fresh Postgres 16 and Redis, on `f3b540b5`)

- `db:migrate`, the worker role-contract probe seed and `db:roles`, as CI does. The 0411 rollback
  was applied and re-migrated, and the grants were checked.
- `packages/db`:
  - `migration-0411-zoho-catalogue-sync` and `migrate-roles`: 78 passed.
  - `worker-app-role` as `worker_app`: 51 passed.
- `packages/persistence` zoho-catalogue-sync, integration included: 8 passed.
- `packages/artwork-register-contracts`: 654 passed.
- `packages/queues`: 77 passed.
- `apps/worker` (`--maxWorkers=2`, with `MIGRATION_TEST_DATABASE_URL`, `DATABASE_URL_WORKER` and
  `WORKER_ROLE_CONTRACT_REQUIRED=true`), covering `integrations/zoho`, `jobs`, `workers`,
  `container`, `env` and `health`: 129 files, **1552 passed, none skipped**. That includes
  `worker-store-role-contract` (349, with probes for every new store method) and the catalogue
  integration test as `worker_app`.
- `apps/api` (webhooks, zoho services, env, app, rate limit, container): 161 passed.
- `apps/shop-admin` (`components/from-zoho`, `server/domain`): 857 passed.
- `apps/shop-api` (`application/artwork-register`, `routes/admin`, `container`): 1509 passed,
  44 skipped (Postgres-gated tests outside this change).
- `turbo typecheck lint build` for db, persistence, queues, artwork-register-contracts, api, worker,
  shop-api and shop-admin: 55 of 55 tasks passed.
- `biome check` on every changed file: clean.
- `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks`, `lint:brand-name`,
  `lint:legal-names`, `lint:z-schema-transform`, `lint:client-boundary` and `lint:client-copy`: ok.
  `lint:layers` also scanned a local agent worktree under `.claude/`; that is not part of the repo,
  and there were no violations in it.

### Still open

- **COQL ordering.** The keyed read uses `order by Modified_Time asc, id asc`. COQL accepts several
  order fields, but ordering by `id` has not been tried against the sandbox. The sandbox dry run
  (steps in `zoho.md`) will show it: if Zoho refuses, the pass fails with Zoho's message, which is
  visible.
- **Terraform and GitHub variables.** The new API settings (`ZOHO_ARTWORK_NOTICE_MODIFIED_TIME`,
  `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE`) have safe defaults and are in both `.env` examples. They are
  not wired in Terraform or GitHub variables, as for the other new settings.

## Final recheck

Verdict: FIX FIRST

Rechecked head `f3b540b5` (unchanged after a fresh fetch) against current `origin/main` at
`57a02f36`. Main moved one commit since the fix merge (`94d7865b` to `57a02f36`, #1608, staff-ui
only, no migration). I read the code rather than the notes, and ran my own scratch tests against a
fake COQL that filters, orders by time then id, and pages like Zoho.

Two defects remain, both small to fix. The first is a narrow case of the original blocker (offset
paging over a set that changes), left in the same-second path. The second makes deletion detection
stop for good once 200 runs have been deleted over the catalogue's life.

### Still blocking

1. **The same-second path still pages by offset, so it can step over a record.**
   `zoho-catalogue-master-reader.ts:134-136` reads a second that has more than a page of records with
   `Modified_Time = '<s>' order by id limit <offset>, 200` (`catalogue-coql.ts:74-81`). If a record
   in that second that has already been read is saved (or deleted) between the first page and the
   offset page, it leaves the set. Every later record then shifts down by one, and the next offset
   steps over one record. The comment at `catalogue-coql.ts:71-72` accounts for the record that
   leaves, but not for the record that shifts. The record that is skipped keeps time `s`. The
   resaved record comes back later at a newer time, so the watermark moves past `s` by more than the
   5-minute overlap, and later incremental checks never read the skipped record. Only the next
   nightly pass reports it. That breaks the reader's own contract ("Every record version ... is
   returned once, even when records are saved while the pages are read", reader lines 30-33).
   - It needs more than 200 records with one `Modified_Time` second (a mass update or an import),
     and a save or delete of one of them in the second or so between two COQL calls. That is rare,
     but it is the same mechanism as the original finding 1, and PR 3 applies this reader live.
   - Fix: page the second by key, not by offset:
     `Modified_Time = '<s>' and id > '<last id>' order by id limit 0, 200`. That also removes the
     2,000 limit (below).
   - Scratch tests R5 and S3 (below) reproduce it. R5 reads 250 records in one second and saves
     record #5 before the offset page, and `…0200` is never returned. S3 runs the same case through
     `ZohoCatalogueSyncService` with the real reader: after four incremental checks `…0200` is
     still not assessed, and the next nightly pass assesses it.

2. **Deletion detection is starved once 200 runs are gone.** `notSeenSince`
   (`drizzle-zoho-catalogue-sync.store.ts:428-449`) returns records with `last_seen_at < pass start`
   ordered by `last_seen_at asc`, limit 200, and does not filter on `gone_at`. A run that is gone
   keeps its old `last_seen_at` and is never purged, because the ledger is never purged
   (`zoho-catalogue-sync.job.ts:44-46`). So once 200 runs have been deleted in Zoho over time, those
   200 fill the limit every night. A run deleted later is never confirmed, never marked gone and
   never held (`run_deleted_with_sales`). Meanwhile `zoho_catalogue_deleted_backlog` warns every
   night that "the rest wait a night", which is no longer true.
   - Fix: select runs not yet gone first (or apart from the cap, since a gone run costs no Zoho
     read), for example `order by (gone_at is not null), last_seen_at`. Better still, cap only the
     Zoho confirmations, and read held gone runs without the 200 limit.
   - Scratch test S4: nightly with 205 runs, then 200 deleted, then a new run seen and then deleted.
     After two more nightly passes the new run's `gone_at` is still null.

### Verified

- **Keyed paging.** `catalogue-coql.ts:59-67`: `Modified_Time >= '<cursor>' order by Modified_Time
  asc, id asc limit 0, 200`. The reader moves the cursor to the last row's second, inclusive
  (reader 125-131). It dedupes by `(id, Modified_Time)` (reader 107). The page after the tie path
  uses `>` (reader 141-142). Outside the same-second path nothing pages by offset, and a record saved
  between pages is read again at its new time (R1).
- **Overlap and watermark.** `catalogue-sync-service.ts:304` reads from watermark minus 5 minutes
  (`CATALOGUE_WATERMARK_OVERLAP_MS`, line 66). The watermark goes to the newest `Modified_Time`
  processed (lines 337-341), and only forward: in the `finally` at 345-349, and through `GREATEST`
  in the store (`advance`, store 64-80). An early stop keeps what it processed. S2 stops at the
  credit floor after two pages, and the next check finishes the rest with nothing missed.
- **Idempotency per (mode, module, record, Modified_Time).** The incremental check reads
  `assessedVersions` and skips versions at least that new (service 313-333, `isAssessed` 646-648).
  The print and artwork notices skip through `alreadyAssessed` (160, 187). The nightly pass passes
  an empty map, so it reassesses by design (320). `markSeen` keeps `assessed_modified_at` with
  `GREATEST` (store 419). S1: the record at the watermark's exact second, saves between pages and
  two overlapping incremental checks produce no repeated outcome.
- **Deletes.** Only the nightly pass looks for deletions, inside the `try` after both modules were
  read to the end (service 247-248), so a pass that stopped early or failed never does. Confirmation
  by id is capped at `DELETED_RUN_CHECK_LIMIT = 200` (69, 359-364), and a run Zoho still has is
  marked seen (372-375). A gone run is judged on its own listing from the last-read facts
  (`deletedRun`, 476-505, `listingFrom: "last_read"`), so a companion run uses its own sales. See
  blocker 2 for the cap's ordering.
- **Identity conflict is a hold.** `productHolds` raises `identity_code_conflict`
  (`catalogue-holds.ts:667-675`), and `assessOriginal` maps any remaining `conflict` to a hold, never
  `update` (`assess-original.ts:142-150`). Last check labels it (`zoho-catalogue-check.vm.ts:59`).
  Nit: that fallback hold has `holds: []` and no `laxSyncIssue`, so PR 3 would have nothing to write
  for it.
- **Artworks `modifiedTime` rollout.** `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME` is `accept_missing`
  (default) or `required` (`apps/api/src/env.ts:218-221`). Missing is accepted only in
  `accept_missing` (`zoho-artwork-notice.service.ts:56-60`). An invalid or future time is a 400 in
  both modes (`zoho-notice-time.ts:18-23`). Tests cover both modes and the no-secret, no-body log.
  The runbook is at `zoho.md:216`. Nit: the workflow setup step `zoho.md:247` still says "both are
  required: a notice without `modifiedTime` is refused with `400`". That is true only with
  `required`.
- **Retention.** Daily at 04:15 London. Outcomes are kept 30 days and runs 90, in batches of 5,000
  with at most 100 batches. The newest run of each kind is kept (`zoho-catalogue-sync.job.ts:17-62`,
  store 299-340). On my database `worker_app` has DELETE only on `zoho_catalogue_sync_outcome` and
  `_run`; `_state` and `_record` are INSERT, SELECT and UPDATE only. `shop_app` has SELECT on
  outcome and run, and `api_app` has nothing.
- **Nits 7 to 13.** 7: `Record<HoldReason, string>` with a type-only import, and `Object.hasOwn`
  for the fallback (`zoho-catalogue-check.vm.ts:1,35,114`). 8: `laxSyncIssue(holds)` in both
  assessors and the deleted-run path. 9: `passFigures` in SQL (service 608). 10: own
  `zoho-catalogue-sync` queue (`queue-names-platform-cron.ts:28`, `platform-cron.ts:300`). 11:
  `ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE`, default 600, at least 60, per route (`env.ts:226`). 12: the
  test builds the routes with `registerZohoNoticeRateLimits` and does not read source text. 13:
  `seedGauges()` is called at start-up (`create-worker-container.ts:568`). All fixed.
- **More than 2,000 records in one second.** The read throws `zoho_catalogue_read_cannot_advance`
  (reader 135). It is loud, not silent (R4), and exactly 2,000 reads fine (R3). But both passes
  start at or before that second, so the incremental check and the nightly pass would fail on every
  run until code changes. Keyed paging inside the second (blocker 1's fix) removes this.

### Scratch tests

The file is kept at `scratchpad/recheck/zz-recheck-scratch.test.ts`, outside the repo, and was
removed from the worktree. It uses the real `CoqlZohoCatalogueMasterReader`, and for S1 to S4 the
real `ZohoCatalogueSyncService` with an in-memory store that has the same semantics (GREATEST,
the ordering of `notSeenSince`). 9 of 9 behaved as described:

- R1: 401 runs, one at a time apart, with a different record saved before every page. Every final
  version is read, and every record at least once.
- R2: 250 records in one second, starting from that second. 250 are read, with no duplicates.
- R3: exactly 2,000 in one second, then one more. All 2,001 are read.
- R4: 2,001 in one second. The read throws.
- R5: blocker 1, `…0200` missed.
- S1: nightly, then a record at the watermark's exact second plus five saves during the next
  check, then a second check. Every record's current version is assessed, and no version is
  assessed twice.
- S2: credit floor after two pages, then the next check. Nothing missed.
- S3: blocker 1 through the service. It is missed by four incremental checks and found by the
  nightly pass.
- S4: blocker 2.

### Gates (on `f3b540b5`, Postgres 16 and Redis on private ports)

- `db:migrate`, the worker role-contract probe seed and `db:roles`: ok. Journal: idx 401, 402 and
  403 (0409, 0410 from main, 0411), and `when` is strictly increasing over the whole journal.
- `0411_rollback.sql` applied: the 4 tables are gone and the history row count went 403 to 402
  (it deletes `created_at = 1813752000000`). Migrated again and roles applied: 4 tables, 403.
- `git merge-tree --write-tree origin/main HEAD`: clean (`ad2f5c0a`). Main has no migration after
  0410.
- Tests, `--maxWorkers=2`, run as `worker_app` with `WORKER_ROLE_CONTRACT_REQUIRED=true`:
  - persistence zoho-catalogue-sync (integration included): 8 passed.
  - db `migration-0411`, `migrate-roles` and `worker-app-role`: 129 passed.
  - worker `worker-store-role-contract` and the catalogue integration test: 351 passed.
  - worker `integrations/zoho`, `jobs`, `workers`, `container`, `env` and `health`: 1552 passed.
  - api `routes/webhooks`, `services/zoho`, `env`, `app` and `container`: 154 passed.
  - queues: 77 passed.
  - artwork-register-contracts: 654 passed.
  - shop-admin `components/from-zoho` and `server/domain`: 857 passed.
  - shop-api `application/artwork-register`, `routes/admin` and `container`: 1509 passed, 44
    skipped (Postgres-gated, outside this change).
- `turbo build` for worker, api, shop-api and shop-admin: 39 of 39 tasks.
- `turbo typecheck` for worker, api, shop-api, shop-admin, db, persistence, queues and
  artwork-register-contracts: 43 of 43 tasks.
- `biome check` on the 78 changed ts, tsx and json files: clean. `lint:deps`, `lint:layers`,
  `lint:datetime`, `lint:test-mocks`, `lint:brand-name`, `lint:legal-names`,
  `lint:z-schema-transform`, `lint:client-boundary` and `lint:client-copy`: all exit 0.
- **Dry-run write probe (repeated).** With `log_statement=mod` on `worker_app`, the catalogue
  integration test (2 passed) sent only these writes: `insert into zoho_catalogue_sync_outcome`
  (2), `zoho_catalogue_sync_record` (2), `zoho_catalogue_sync_run` (1),
  `zoho_catalogue_sync_state` (2) and `update zoho_catalogue_sync_run` (1). Nothing went outside the
  PR's tables. On the Zoho side the reader still depends only on `CrmCoqlQuery.queryCoql`.

### CI

Check runs on head `f3b540b5`: 41 in all, 40 `success` and 1 `skipped` (`art-browser-gates`, path
filter). These include `ci-result`, `test`, `build`, `static-checks` and `worker-role-contract`.
Green.

### Still open (not blocking)

- COQL ordering by `id` (and, with the fix, `id > '<x>'`) has still not been tried against the
  sandbox. The sandbox dry run will show it.
- The nits above: the `zoho.md:247` wording, and the empty `holds` on the fallback
  `identity_code_conflict`.
- The new API settings are still not wired in Terraform or GitHub variables (defaults are safe).

## Fixes after final recheck

Fixed on the PR branch in `9f826e1a` (on top of `f3b540b5`). `git merge-tree` with current
`origin/main` (`e6d97e6c`) is clean. No migration: the new ledger read uses the record table's
primary key `(mode, module, zoho_record_id)`.

### Blocker 1: same-second path paged by offset (fixed)

- The reader now uses keyset paging over `(Modified_Time, id)` for every page, and never uses an
  offset (`zoho-catalogue-master-reader.ts:94-117`, `catalogue-coql.ts:67-77`). The first page is
  `Modified_Time >= '<from>'`. Every later page reads strictly after the last row returned:
  `(Modified_Time > '<t>' or (Modified_Time = '<t>' and id > '<id>')) order by Modified_Time asc,
  id asc limit 0, 200`. The cursor comes from the raw row, so a row the mapper drops still moves
  it. A page that would not move the cursor forward throws `zoho_catalogue_read_cannot_advance`
  rather than looping.
- `catalogueModifiedAtQuery` (the offset query inside one second) is removed, and so are the
  2,000-per-second limit and the dedupe set. Keys only go up, so no version can be returned twice.
- Tests (`zoho-catalogue-master-reader.test.ts`) use a fake COQL that handles the `>=` start and the
  keyset filter, sorts by time and then by id as a number, and pages:
  - 2,450 records in one second plus one later: all 2,451 are read, in 13 queries, each `limit 0, 200`.
  - 600 records in one second. After page 1, one record already read is saved. After page 2,
    another is deleted. All 600 are read, including `…0200` and `…0400` (the first records after
    each boundary), and the saved one is read again at its new time.
  - 1,000 records in one second, then 300 more. Before every later page, two new records are
    inserted, one already-read record in the shared second is saved, and one not-yet-read record is
    saved past the cursor. Every original record, every inserted record and every final version is
    read, and no version is returned twice.
  - A page that does not move the cursor throws.
  - I checked the tests against the old reader by adding the old query shapes to the fake. The three
    paging tests fail there (`…0201` missed, and `cannot_advance` over 2,000 in one second). They
    pass with the fix.
- Docs: the "No gap at the boundary" paragraph in `docs/integrations/zoho.md` now describes the
  keyset query.

### Blocker 2: deletion detection starved once 200 runs are gone (fixed)

- `notSeenSince(mode, module, since, { gone, afterId, limit })` now returns one page, ordered by
  `zoho_record_id`, after a cursor. It filters `gone_at is null` (not yet confirmed) or
  `gone_at is not null` (already gone), so the two sets are separate
  (`drizzle-zoho-catalogue-sync.store.ts:441-470`, interface `ZohoCatalogueUnseenPage`).
- `findDeletedRuns` (`catalogue-sync-service.ts:367-436`) works in two phases:
  1. **Unconfirmed runs.** It pages through them by id cursor and confirms each with Zoho, at most
     `DELETED_RUN_CHECK_LIMIT` (200) Zoho reads per pass. A confirmed run always leaves the set:
     it is marked gone, or it is marked seen if Zoho still has it. So a backlog drains over the
     following nights, and runs already gone never take a place in the set. Each page's
     `markGone` and outcomes are written in a `finally`, so a credit-floor stop keeps what was
     already confirmed. `zoho_catalogue_deleted_backlog` fires only when the cap was reached with
     runs left. Its message now says the next passes confirm the rest.
  2. **Runs already gone.** These need no Zoho read. They are paged by id over the whole set and
     judged again, and only holds are reported, as before. Runs marked gone in phase 1 of the same
     pass are skipped, so they are not reported twice.
- Tests (`catalogue-sync-service.test.ts`, "more than a pass's worth of deletions"):
  - 250 runs gone long ago (all with lower ids) plus one run newly missing: on the first night,
    Zoho is asked about only the new run, and it is marked gone and reported once. This is the
    scenario S4 tested.
  - 450 runs missing at once, plus one with a lower id than all of them deleted before the second
    night. Over three nights, Zoho is asked at most 200 times a night. All 451 are asked exactly
    once, reported once and marked gone. The backlog alert fires on nights 1 and 2 and not on night 3.
  - Store integration test (Postgres): paging by cursor with `limit 2` over 4 gone and 3
    unconfirmed records returns each set in id order, with no overlap and nothing missed.
  - The worker role-contract probe for `notSeenSince` was updated to the new signature and passes
    as `worker_app`.

### Still open (not blocking), taken

- `zoho.md:247` now says that `productId` is always required, and that `modifiedTime` is required
  only with `ZOHO_ARTWORK_NOTICE_MODIFIED_TIME=required` (the default `accept_missing` accepts a
  notice without it). An invalid or future time is a 400 in both modes.
- The fallback `identity_code_conflict` hold in `assess-original.ts` now carries one hold per
  conflicting LAX-owned field (`stockCode` maps to `Reference_Stock_Code`, `waitsFor: zoho_edit`,
  with a message) and a `laxSyncIssue` line, so PR 3 has something to write. The field holds catch
  every LAX-owned change Zoho can make today, so the new test
  (`assess-original-conflict.test.ts`) turns `productHolds` off to reach the fallback. It fails on
  `f3b540b5` and passes now.

### Still open (not taken)

- COQL `id > '<x>'` and the grouped `or` / `and` have not been tried against the sandbox. COQL
  documents both bigint comparison and bracketed criteria, but the sandbox dry run is the proof. If
  Zoho refuses the query, the pass fails loudly with Zoho's message. It does not skip anything.
- The new API settings are still not wired in Terraform or GitHub variables. The defaults are safe.
  I left this alone because it is not clearly a code fix.

### Gates (on `9f826e1a`, Postgres 16 on a private port)

- `db:migrate`, the worker role-contract probe seed and `db:roles`: ok.
- Tests, `--maxWorkers=2`, with `DATABASE_URL_WORKER` as `worker_app` and
  `WORKER_ROLE_CONTRACT_REQUIRED=true`:
  - worker `integrations/zoho`, `jobs`, `workers`, `container` (with the store role contract),
    `env` and `health`: 130 files, 1558 passed.
  - persistence `zoho-catalogue-sync` (integration included): 9 passed.
- `turbo typecheck` for worker, persistence, api, shop-api and shop-admin: 40 of 40 tasks.
- `turbo build` for worker, api, shop-api and shop-admin: 39 of 39 tasks.
- `biome check` on the 13 changed files: clean. `lint:deps`, `lint:layers`, `lint:datetime`,
  `lint:test-mocks`, `lint:brand-name`, `lint:legal-names`, `lint:z-schema-transform`,
  `lint:client-boundary` and `lint:client-copy`: all exit 0.
- CI on `9f826e1a` had not finished when this was written.

## Final recheck 2
Verdict: SHIP

Rechecked head `9f826e1a` (unchanged after a fresh fetch) against `origin/main` at `e6d97e6c`. I
read the code, not the notes, and wrote my own adversarial tests against the real
`CoqlZohoCatalogueMasterReader` and the real `ZohoCatalogueSyncService`. Both fixes from "Fixes
after final recheck" are in the code and hold up. I found nothing blocking. One gap remains: a
record saved during a pass can be missed until the next nightly pass. It needs an unusual
sequence of saves, the dry run writes nothing, and the fix is one line, so I list it as "fix
before PR 3", not as a blocker. CI on `9f826e1a` is not green yet: one unrelated flaky test failed,
and two jobs were still running (see CI below).

### 1. Keyset paging by (Modified_Time, id): verified

- **The query.** `catalogue-coql.ts:73-76`. The first page is
  `Modified_Time >= '<from>'`. Every later page is
  `(Modified_Time > '<t>' or (Modified_Time = '<t>' and id > '<id>')) order by Modified_Time asc,
  id asc limit 0, 200`. No offset is used anywhere on the catalogue modules (only the Artists
  directory still pages by offset, up to 2,000). `<t>` is formatted in UTC by `formatCoqlTime`.
  Rows that come back in the org's zone (`+01:00`) are parsed back to the same instant. My fake
  sends `+01:00` and the round trip is exact.
- **The cursor.** It comes from the raw last row (`reader:204-209`), so a row the mapper drops
  still moves it. `compareKeys` orders by second and then by id as a number (length first, then
  text). That matches Zoho's bigint order for digit strings. A page that does not move the cursor
  throws, so a stall fails loudly.
- **How ids are compared.** The query sends `id > '<digits>'` as a quoted literal. Zoho's COQL
  treats `id` as a bigint, and its own docs quote ids the same way (`id = '…'`). If Zoho compared
  it as text, paging would still be correct as long as all ids have the same number of digits,
  which is true for one module in one org (19 digits). R5 shows what would happen with mixed
  lengths and text comparison: 150 of 400 records are skipped, silently. That is not a real case
  today, but the sandbox dry run should confirm the bigint comparison, as already noted. R6 shows
  that an id sent as a JSON number above 2^53 would corrupt the cursor. Zoho sends ids as strings,
  and `rowKey` only converts numbers to text in case one ever arrives. Not a defect.
- **The adversarial reader tests all pass** (R1 to R4). Any number of records in one second pages
  completely across 200-row boundaries, including the first record after each boundary. Records
  can be saved before or after the cursor, deleted, or inserted with higher ids between pages:
  every record present for the whole pass is read, every final version is read, and no version is
  read twice.
- **A limit of any keyset read: R4.** Suppose the pass is reading the current second, and a record
  with a lower id is saved in that same second after the page was fetched. That record's key is
  now behind the cursor, so this pass does not read it. The reader's docstring (`reader:124-128`,
  "every record version … is returned once, even when records are saved while the pages are
  read") claims more than any keyset read can deliver. The service relies on the 5-minute overlap
  to catch these records, and in the usual case it does: S1 shows the next incremental check
  picks the record up.
- **The remaining gap: S2, not blocking, fix before PR 3.** The overlap only works if the watermark
  stays within 5 minutes of the missed record. `readModule` moves the watermark to the newest
  `Modified_Time` it processed (`catalogue-sync-service.ts:344-355`). Suppose that after the tie
  above, the same pass keeps finding new saves (more than 200 between pages) for over 5 minutes,
  as in a long mass update. The watermark then ends up more than 5 minutes past the missed record.
  In S2, four incremental checks in a row miss it, and only the next nightly pass assesses it
  (notices may also catch it if the workflow fires). The docs sentence "A record saved later in
  that same second … is inside the next check's overlap" (`zoho.md:463`) is not always true.
  - Fix (one line): cap the watermark at the time the pass started, for example
    `to = min(newest, startedAt)` in `readModule`. Any save behind the cursor happens after the
    pass started, so the next check's overlap always covers it. The ledger already drops versions
    that were assessed, so the cost is reads, not repeated outcomes.
- **Credit floor and resuming: verified.** In S3 the first nightly stops at the credit floor
  partway through a 450-record second. In S4 an incremental check stops after one page of 650
  records saved in one second. In both, the watermark keeps the second it reached, the next
  incremental check finishes the rest, every final version is assessed, and no incremental check
  assesses a version twice.
- Minor, not blocking: if two saves land in the same second, both have the same
  `(id, Modified_Time)`. The incremental check and the notices then skip the second save as
  already assessed. A Zoho workflow that updates fields right after a save can do this. Only the
  nightly pass would see the second save's content. This is worth recording for PR 3.

### 2. Deletion detection past 200 deletions: verified

- `findDeletedRuns` (`service:367-433`) and `notSeenSince` (store `441-470`) work as the fix notes
  describe. The unconfirmed runs (`gone_at is null`) are paged by id, and Zoho is asked about at
  most 200 of them a pass. Every run confirmed leaves that set. Runs already gone are paged
  separately and need no Zoho read. Each page's `markGone` and outcomes are written in a
  `finally`.
- D1 covers 650 deletions in Zoho. On three nights, a new run with a lower id than all of them is
  also deleted, and night 2 hits the credit floor after 50 confirmations. Over six nights,
  Zoho is never asked more than 200 times a night. Every one of the 653 runs is asked about
  exactly once, marked gone and reported once as `not_found_in_zoho`. No run still in Zoho is
  marked gone. Night 2 keeps its 50 (`gone` total 250 after it). The backlog alert by night is
  `[true, false, true, true, false, false]`: night 2 stopped at the floor, which raises its own
  alert, and the last 3 runs are confirmed on night 5.
- Ordering of ids: Postgres orders and compares `zoho_record_id` as text, using the same collation
  for `order by` and `>`. The cursor is therefore consistent even though it is not numeric order.
  My in-memory store uses text order too.

### 3. The dry run writes nothing to Zoho, the register or LAX Shop: verified

- **Zoho.** The reader depends only on `CrmCoqlQuery.queryCoql`, which sends COQL selects. The
  container builds it from `createZohoCoqlQuery(env)` (`create-zoho-catalogue-sync.ts:63`).
- **Register.** The type allows only `Pick<IArtworkRegisterReader, findById | findByZohoProductId |
  findByStockCode | highestStockNumber>`. The repository passed in can write, but the service
  cannot reach those methods.
- **LAX Shop and the registry.** Both readers (`drizzle-print-run-lax-facts.reader.ts` and
  `drizzle-derived-code-registry.reader.ts`) contain no insert, update or delete.
- **Postgres write probe.** On my own Postgres 16, with `log_statement=mod` and
  `log_line_prefix='[%u] '`, I ran the catalogue integration test (2 passed) as `worker_app`. Its
  byte-for-byte snapshot of the register rows, register events, `shop_artwork` rows and series
  count is unchanged. `worker_app` sent only these writes: `insert into
  zoho_catalogue_sync_outcome` (2), `zoho_catalogue_sync_record` (2), `zoho_catalogue_sync_run`
  (1), `zoho_catalogue_sync_state` (2) and `update zoho_catalogue_sync_run` (1). Nothing outside
  the PR's tables. The snapshot only covers the seeded rows, but together with the probe, which
  sees every write, this is complete.

### 4. CI on `9f826e1a`: not green at the time of writing, red for a reason unrelated to the PR

- At the time of writing: 40 check runs. 36 passed, 1 was skipped (`art-browser-gates`, path
  filter) and 1 failed (`test`). `build` had passed the Build step and was in its last route
  JavaScript self-check. `browser-gates` was building LAX Admin, with every earlier gate passed.
  `worker-role-contract`, `static-checks`, `build-packages`, all vitest shards and the shop smoke
  jobs passed.
- `test` failed in `@auction/persistence` on one test:
  `src/repositories/drizzle-stale-payment-canceller.integration.test.ts > cancels an unpaid invoice
  nothing touched since the check began` (`expected false to be true`, line 96). The PR does not
  touch this file or anything it uses. It passed 3 times out of 3 on my database at this head. It
  compares `now()` timestamps within one transaction, so it looks like a timing flake. Rerun the
  job. Every other package's tests in that job passed, including worker (130 files) and
  persistence (185 of 187 files).
- Before merging: rerun `test`, and confirm that `build` and `browser-gates` finish green.

### Adversarial tests

The file is `review-tests/pr1616-recheck2-adversarial.test.ts` on this branch. To run it, copy it to
`apps/worker/src/integrations/zoho/catalogue/` on the PR head. It was run from there and then
removed from the PR worktree. It includes a fake Zoho that filters, orders by `Modified_Time` and
then by id as a bigint, refuses offsets and limits over 200 on `Print_Products`, sends `+01:00`
times and stamps each save with a wall clock to the second. It also has an in-memory
ledger with the store's semantics. 11 of 11 pass, and each test asserts the behaviour described:

- R1: 450 records in one second plus 30 later. Each is read once, every query is
  `limit 0, 200`, and `…200` and `…400` are read.
- R2: 18- and 19-digit ids in one second page by number. All 500 are read.
- R3: before every page, one record already read is saved, one not yet read is saved, one is
  deleted and one higher id is inserted. Nothing is missed or repeated, and every final version
  is read.
- R4: an older record saved in the live second behind the cursor is not read in that pass (the
  limit described above).
- R5: if `id >` were compared as text with mixed-length ids, 150 of 400 would be skipped. This
  documents the assumption.
- R6: a JSON number id above 2^53 loses precision. This documents why ids must stay strings.
- S1: a nightly pass at the live edge with 450 records in one second and saves behind the cursor.
  The next incremental check assesses every final version and repeats none.
- S2: the gap above. A pass that keeps finding saves for more than 5 minutes leaves the watermark
  more than 5 minutes past the missed record. Four incremental checks miss it, and the next
  nightly pass assesses it.
- S3 and S4: credit-floor stops inside a shared second, on the first nightly and on an
  incremental check. Resuming misses nothing and repeats nothing.
- D1: 650 (plus 3) deletions with a credit-floor stop, as described above.

### Commands run (head `9f826e1a`, Postgres 16 on a private port)

- `pnpm install --frozen-lockfile`. `turbo build --filter=@auction/worker^...`: 27 of 27.
- `initdb`, then `pg_ctl` (port 55716, `log_statement=mod`). `pnpm --filter @auction/db
  db:migrate`, then `pnpm --filter @auction/db exec tsx
  scripts/seed-worker-role-contract-probes.ts`, then `pnpm --filter @auction/db db:roles`: ok.
- Run as `worker_app` with `WORKER_ROLE_CONTRACT_REQUIRED=true`, `--maxWorkers=2`:
  - worker `src/integrations/zoho src/jobs src/workers src/container`: 130 files, 1539 passed
    (my 11 included).
  - worker `src/env src/health`: 30 passed.
  - persistence `zoho-catalogue-sync` (integration included): 9 passed.
  - db `migration-0411 worker-app-role migrate-roles`: 129 passed.
  - the catalogue integration test, twice with the write probe: 2 passed each time.
  - persistence `drizzle-stale-payment-canceller` (the CI failure): 8 passed, 3 runs out of 3.
- `turbo typecheck` for worker, persistence, api, shop-api and shop-admin: clean, except at first
  for type errors in my scratch file, which I fixed. After that, `tsc --noEmit` for the worker
  was clean with the file in place.
- `biome check` on the 78 changed ts, tsx and json files: clean. `lint:deps`, `lint:layers`,
  `lint:datetime`, `lint:test-mocks` and `lint:brand-name`: all exit 0.
- CI: check runs and job logs read through the GitHub MCP tools.

### Still open (not blocking)

- S2: cap the watermark at the pass start, and fix the `zoho.md:463` sentence and the reader's
  docstring to match. Do this before PR 3 applies the reader live, or now, since it is one line.
- Same-second double saves are skipped by the incremental check and the notices. Record this for
  PR 3.
- The COQL bigint `id >` comparison and the bracketed `or` / `and` are still untested against the
  sandbox. A refusal fails loudly.
- The new API settings are still not wired in Terraform or GitHub variables. The defaults are safe.
