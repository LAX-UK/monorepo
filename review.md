Verdict: FIX FIRST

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
