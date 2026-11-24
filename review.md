Verdict: FIX FIRST

# Review of PR #1692: Zoho catalogue master, the order mirror (PR 3c)

Reviewed head `392569c1` against `origin/main` `3b8aa2a9`, using design `docs/design/zoho-catalogue-master.md` sections 1.3 to 1.5, 3.1, 4.4, 8 row 3 and 10. The PR branch was not changed. Nothing was written to a real Zoho org: every run used the in-memory `FakeZohoCrm` and a local Postgres 16.

## What I ran

| Check | Result |
| --- | --- |
| `db:migrate`, probe seed, `db:roles`, `@auction/db test -- worker-app-role` (as in the CI `worker-role-contract` job) | pass (54) |
| Worker `src/integrations/zoho/{fulfilment,catalogue}` and the container role contracts, with `worker_app` DB env (`--maxWorkers=2`) | pass when each DB file runs on its own, including `order-run-facts.integration.test.ts` (10/10) and `catalogue-live` (13/13). See finding 6 for the full CI file list. |
| Worker `src/integrations` and `src/container`, no DB | 1205 passed, 448 skipped |
| `@auction/artwork-register-contracts` vitest | 709 passed |
| `tsc --noEmit` on the worker and the contracts package | clean |
| `turbo build` on the worker and the contracts package | clean |
| biome on the changed files, `lint:deps`, `lint:layers` | clean |
| GitHub CI on the PR head | `worker-role-contract`, `static-checks`, `build-packages` and the vitest shards are green. `build` and `test` were still running when this was written. |

I also ran my own adversarial tests (not committed). They used the PR's unit-test harness: the fake CRM, the in-memory record lock and the real `OrderMirror`, `OrderRunFacts` and `ZohoFulfilmentMirror`. Results are below.

## Findings

1. **[Blocking] The SKU-in-offer check reads Zoho's raw offer on every event, not only when a SKU is first written. It can wipe the print off an existing dispatch record.**
   `OrderPass.mirrorLine` calls `runFacts.skuProblem(run, sku)` on every delivery for every line, against `Print_Size`, `Print_Paper` and `Frames_Offered` as they stand in Zoho now (`runOfferOf`). When the check refuses a line it returns `unmirrored(...)` before `this.parcel.push(...)`. `mirrorDispatch` then writes `parcelPrints(this.parcel)`, and `LAX_Prints` is in the dispatch `clears` list.

   Reproduced live with this sequence:
   - A UNF print is sold and mirrored, and `Dispatch_Fulfilments.LAX_Prints` holds `…-A3-HAH-UNF-COL ED 07/25`.
   - Staff remove `UNF` from `Frames_Offered`.
   - The next order event (pack, dispatch or status) writes `{"LAX_Prints": null}` to the dispatch record. The outcome is `success`, because `reportProblems` is false for those events.

   On `shop.order.paid` and `shop.print.swapped` the same line fails the order for staff (`fatal`). That includes a redelivered paid event for a sale that was legitimate when it was made.

   A size or paper change behaves the same way. Design 3.1 says such a change must be held (LAX keeps its applied value), but here it refuses every sale of the run (`fatal`, reproduced). This contradicts design 1.5 ("LAX writes the SKU record **the first time** a SKU is sold, only when every part is in the offer") and 3.1 (a frame removed while a reservation uses it: "existing reservations complete"). It also breaks "systems always in sync": Zoho loses a fact LAX still holds.

   Fix:
   - Apply the check only when the `Print_SKUs` record does not exist yet, i.e. the first write.
   - Compare against the offer LAX applied (or Zoho's offer plus LAX's held values), not Zoho's raw fields.
   - Always push an already-sold print into the parcel, whatever the offer says.
   - Add tests for "frame removed after sale, then dispatch event" and "size change held".

2. **[Should fix] A missing record or ledger for one run blocks the whole order, including its dispatch and framing records.**
   In live mode, `runOf` throws `print_run_not_in_zoho`, and `mirrorRuns` throws `edition_ledger_not_in_zoho`. This happens in `mirrorLine` and `mirrorRuns`, before `mirrorDispatch`.

   Reproduced: an order with a main-run print and a companion-run print, where the catalogue sync has not yet made the companion's ledger. The delivery throws and writes no `Dispatch_Fulfilments` record, even for the main-run print. A run that is held at import (so the sync never creates its ledger) keeps the order retrying until it dead-letters, and its fulfilment never reaches Zoho.

   Fix:
   - Run `mirrorDispatch` (and framing) before `mirrorRuns`, or isolate per-run failures. For example, record them as problems and return `retry` after the rest of the order is written.
   - Alternatively, keep a not-yet-in-Zoho run out of the line's SKU link only.

3. **[Should fix] Listing events now cost Zoho credits on every edit, and the credit floor does not cover them.**
   `deliverGroup` calls `deliverRun` for every `shop.artwork.updated` and `shop.editions.allocated` event, whether the catalogue step is live or in dry run. Each call makes about five CRM reads:
   - `find` and `printRun` in `resolve`;
   - `printRun`, `find` (Print_Sold) and `ledgerByKey` in `mirrorUnlocked`.

   Title, price and image edits all fire `shop.artwork.updated`. Nothing in this path consults the catalogue's credit floor (`ZOHO_CRM_DAILY_CREDIT_ALLOWANCE`).

   Fix:
   - Limit `deliverRun` to `shop.editions.allocated`. That covers batches added and the collector transfer, which are the only no-order changes to `Held_For_Collector`.
   - Reuse the record read in `resolve` instead of reading `printRun` twice.

4. **[Should fix] A swap that moves an edition to another run leaves the old run's facts stale.**
   `mirrorRuns` covers only the runs on the order's current lines. If `shop.print.swapped` replaces a main-run edition with a companion-run edition (or the other way round), the run that lost the print gets no event. Its `LAX_Allocated_*`, `LAX_Highest_Number_Allocated`, `Print_Sold` and ledger then stay high until some other order or listing event touches it.

   Fix: emit `shop.editions.allocated` for the old run on a cross-run swap, or carry the previous listing in the swap payload. If cross-run swaps are impossible, say so in the docs and add an assert.

5. **[Note] `LAX_Allocated_*` and `LAX_Highest_Number_Allocated` count paid prints only.**
   `createDrizzlePrintRunLaxFactsReader.sales` counts only paid, unreleased lines, but design 1.3 says "reserved or sold". This is consistent across the migration, the 3b write-back and this PR, since all three use `runSalePairs`, so the writers never disagree. However, Zoho's validation rules can let staff lower an allocation below a reservation in an open basket, and only the hold catches it.

   Fix: confirm this with the owner, then align either the design or the reader. Not introduced by this PR.

6. **[Note] The `worker-role-contract` file list is flaky locally, on this PR and on `main`.**
   I ran the CI's exact `--maxWorkers=2` file list four times on the PR, plus the two-file subset (`order-run-facts` + `catalogue-live`) once:
   - The new `order-run-facts.integration.test.ts` failed in 3 of the 4 full-list runs (6 to 7 tests). The errors were `Failed query: select … from shop_order`, a `fatal` where `retry` was expected, and counts from other tests' rows.
   - The subset run failed both files (5 tests), including a 120-second timeout in "retries while the catalogue sync holds the run's record".
   - `main` failed 3 of 3 runs too (in `catalogue-live` and `catalogue-migration`).
   - Each file passes on its own, and GitHub CI was green on this head.

   The likely cause is several files re-running `applyApplicationRoleGrants` and sharing one database at once. The PR adds a file of the same kind. Consider giving the role-grant re-application its own setup step, or `--no-file-parallelism` for this job.

7. **[Verified OK]**
   - **Ownership:** only LAX-owned fields are written (`RUN_SALE_FIELDS`, `Print_Sold`, the ledger actuals and `Held_For_Collector`). Open runs never get the numbered fields; the test "an open run's numbered limit fields are never written" covers this.
   - **Compare before write:** `runSaleWrite`, `liveLedgerWrite` and `planWrite` write only differences. My test I showed the second and third deliveries of the same event write nothing.
   - **Lock and journal reuse:** the step reuses `DrizzleZohoCatalogueRecordLock` with the same `zoho_catalogue_record:Print_Products:{id}` key as the 3b `processRun`, so the two writers cannot interleave. A busy record is `retry`. My test R ran two concurrent deliveries: one succeeded and one was retried. The shared `runSalePairs` and `liveLedgerWrite` are reused, not duplicated. The step adds no new journal.
   - **Original sold mid-run:** `shop.editions.allocated` from `collector-transfer.ts` reaches `deliverRun`. My test G showed `Held_For_Collector` drop to 0 with no order. Refunds and cancellations of paid orders lower the counts, because released lines still reach `runOf` (the PR's test passes).
   - **Defaults:**
     - `ZOHO_ORDER_MIRROR_CATALOGUE_MODE` defaults to `off`, and `off` builds nothing.
     - In dry run, my test D confirmed no `LAX_*` field or `Held_For_Collector` is written.
     - Live is refused unless the fulfilment mirror and the catalogue sync are live, the allow-list is empty, the group mirror is `dry_run` and the collector-share fields are on.
     - That coupling also stops the revert's "group mirror follow" while the step is live.
   - **Migrations:** this PR adds no migration, rollback SQL or grant change. The worker already holds the column grants the migration's LAX reader uses, and the worker_app integration test passes. There is no numbering conflict with `main` (latest `0413_zoho_catalogue_flip`) or with #1690 and #1691. #1689 as fetched still adds `0413_shop_gallery_sale.sql` / `0413_rollback.sql`, which collides with `main`'s 0413. That is #1689's issue, not this PR's.
   - **Apportionment:** this PR does not touch the 10/10/4 apportionment. It reads `lax.actuals` from the #1589 code path unchanged.
   - **Gallery sales (#1689, not merged):** these are shop orders on the gallery channel and go through `shop_order.paid_at`, so this reader will count them once #1689 merges. Once #1689 rebases, its `gallery-order-mirror.integration.test.ts` should also cover the catalogue step live.

## Adversarial tests run (not committed)

| Test | Result | What it shows |
| --- | --- | --- |
| A, A2 | fail | Frame removed after a sale: the dispatch print is cleared (finding 1). |
| J | fail | A held size change makes every sale of the run `fatal` (finding 1). |
| C | fail | A missing companion ledger blocks the order's dispatch record (finding 2). |
| I (idempotent, three deliveries) | pass | |
| D (dry run writes no `LAX_*` field) | pass | |
| R (concurrent deliveries) | pass | |
| G (collector transfer with no order) | pass | |

## Fixes after review

All fixes are on `feat/zoho-catalogue-master-3c`, one commit per finding, after merging `origin/main` (`3b8aa2a9`) in. No migration was added. Nothing was written to a real Zoho org: every test uses `FakeZohoCrm` and a local Postgres 16. Each new test was checked to fail with its fix reverted.

1. **[Blocking] SKU-in-offer check on every event (fixed, `2a80d675`).**
   - Fix: `OrderPass.mirrorPrint` pushes the print into the parcel before any offer check, then checks the offer only when the SKU's `Print_SKUs` record does not exist yet (first write). `OrderRunFacts.skuProblem` accepts a SKU that is in Zoho's offer **or** in the offer LAX applied (the listing's size, paper and frames, carried on `OrderRun.laxOffer`), so a change the catalogue sync holds (3.1) never refuses what LAX still sells. A run neither side defines an offer for is still refused.
   - Tests (unit, `order-run-facts.test.ts`): "a frame removed after the sale never wipes the print off its dispatch record (review 1, A)" (pack, paid and swap events afterwards write nothing, `LAX_Prints` keeps the print, no `fatal`); "a size change held by the sync (LAX keeps A3) never refuses the run's sales (review 1, J)"; "a size blanked in Zoho and held by the sync does not refuse what LAX still sells"; the existing refusal tests now remove the frame on both sides.
   - Test (Postgres, `order-run-facts.integration.test.ts`): "an offer changed after a sale never refuses that sale; a held size change never refuses LAX's sales (review 1)".
   - `FakeZohoCrm` now also holds `Dispatch_Fulfilments` and `Framing_Jobs`, so the unit test runs the dispatch path.

2. **[Should fix] A missing record or ledger for one run blocks the whole order (fixed, `1a62a754`).**
   - Fix: live, a run that cannot be resolved (`print_run_not_in_zoho`) or kept (`edition_ledger_not_in_zoho`, `catalogue_record_busy`) is deferred. Its print still goes into the parcel, its SKU is not written (nothing hangs from the wrong record) and its frame keeps any existing SKU link. The order's other runs, SKUs, framing and dispatch are written, and only then is the first deferred error thrown, so the delivery is `retry`.
   - Tests (unit): "a companion ledger not in Zoho yet never blocks the rest of the order (review 2, C)" (dispatch has both prints, main run in step, retry completes the companion, then in sync); "a companion with no record yet: the main run, dispatch and framing are still written (review 2)".
   - Test (Postgres): "a companion ledger not in Zoho yet: the order's main run is still kept, then the retry completes it (review 2)", with a real `shop_fulfilment` row: the dispatch record holds both prints on the first, retried delivery.

3. **[Should fix] Listing events cost credits on every edit (fixed, `01238337`).**
   - Fix: `ZohoFulfilmentMirror` runs `deliverRun` only for `RUN_FACT_EVENTS` (`shop.editions.allocated`). `shop.artwork.updated` runs only the group mirror. `OrderRunFacts.resolve` finds the run's record and its offer in one read (`Print_Size`, `Print_Paper`, `Frames_Offered`; `CrmZohoOrderRecords.find` now returns a multi-select as its list), so `printRun` is read once, under the lock. A run costs 4 COQL reads per event, down from 5. Docs and the PR's credit note are updated.
   - Tests (unit): "a title, price or image edit (shop.artwork.updated) costs no run reads (review 3)" (no LAX read and no COQL query); "shop.editions.allocated reads the run's record once to find it and once under the lock (review 3)" (4 queries, one `Print_Products where id`).

4. **[Should fix] A cross-run swap leaves the old run stale (fixed by assertion, `af1c965c`).**
   - Cross-run swaps were already impossible: shop-api picks the replacement from `lockRunPrints(line.artworkId)`, and the order line keeps its `artwork_id`. They are now also refused at the database: `drizzle-print-swap.store.ts` `move` only sells a print of the line's own listing and says "A print can only be swapped for another print of its run" otherwise. The docs say swaps stay in their run.
   - Test (Postgres, shop-api `print-fulfilment.integration.test.ts`): "never swaps a print for one of another run, at the service or the store (Zoho review 4)". The service refuses it, the store refuses it when called directly, and the line and the other run's print are unchanged. Before the fix, the store moved the line.
   - Test (Postgres, worker): "a swap stays in its run, and the run's facts follow it (review 4)". Number 24 is swapped for 19, `LAX_Highest_Number_Allocated` follows (24 → 23), the 3b write-back finds nothing to change, and a further pass writes nothing.

5. **[Note] `LAX_Allocated_*` count paid prints only (not changed, documented).**
   - It is not introduced here, and the owner could not be asked in this unattended run. Counting reservations would need the mirror to hear every basket reservation and expiry, which it does not, so those fields could not always match LAX. The three writers stay on the shared `runSalePairs`. `docs/integrations/zoho.md` ("Sold, not reserved") and the PR's "Still open" list it for the owner.

6. **[Note] The `worker-role-contract` list is flaky (fixed for this PR's file, `b9ac7201`).**
   - Cause found: `order-run-facts.integration.test.ts` made a new `worker_app` pool in every `wire()` call (27 of them) and never closed it, plus an unclosed owner pool. Beside the other files, this exhausted Postgres's connection slots (`remaining connection slots are reserved for roles with the SUPERUSER attribute`). That error is behind the `Failed query: select … from shop_order` and the unexpected `fatal` results. The file now shares one pool and closes both.
   - Result: the CI's exact file list with `--maxWorkers=2` passed 3 of 3 runs, each on a freshly migrated database (691 tests). The remaining local failures in `catalogue-live` / `catalogue-migration` appear only when the list is re-run on the same database without a reset (`duplicate_zoho_product`, delivery counts from earlier runs), and they appear with `--no-file-parallelism` too. That is leftover data, not parallelism, and CI always starts fresh, so no CI change was made.

### Checks run after the fixes

| Check | Result |
| --- | --- |
| `db:migrate`, probe seed, `db:roles`, `@auction/db test -- worker-app-role` | pass (54) |
| Worker `src/integrations` and `src/container` with `worker_app` DB env (`--maxWorkers=2`) | 1813 passed; 1 file failed: `crm-deal-naming-reader.integration.test.ts` (`shop_order_line_target_xor`), the same on `main` as noted in the PR |
| `worker-role-contract` CI file list, fresh DB each time | 3 of 3 pass |
| `order-run-facts.integration.test.ts` | 13 pass |
| shop-api print fulfilment (integration, application, routes) | 43 pass |
| `@auction/artwork-register-contracts` vitest | 709 pass |
| `turbo build lint typecheck` for the worker, shop-api and contracts | 39 of 39 |
| `biome check .`, `lint:deps`, `lint:layers` | clean (3 existing warnings in `packages/staff-ui`) |

## Final recheck (head c462277a)
Verdict: SHIP

Rechecked the current PR head `c462277a83bcf92b5e183aa655a0309796ba30fe`. It is the six fix commits above plus a merge of `origin/main` (`3b8aa2a9`, no newer main since). The PR branch was not changed. Nothing was written to a real Zoho org: every run used `FakeZohoCrm` and a local Postgres 16.

### Each finding, with its fix removed

I removed each fix with a targeted local edit (never committed or pushed) and re-ran the PR's tests, then restored the file.

| Finding | Fix removed | Result |
| --- | --- | --- |
| 1 (blocking) | Offer checked on every event, not only the first SKU write (`run && !printSku` → `run`) | 2 tests fail: unit "a frame removed after the sale never wipes the print off its dispatch record (review 1, A)" and the Postgres "offer changed after a sale…" test |
| 1 (blocking) | LAX's applied offer ignored in `skuProblem` | 3 tests fail, including "a size change held by the sync … (review 1, J)" and the Postgres test |
| 1 (blocking) | Parcel push moved back after the offer check | No test fails. It only matters when a SKU is refused on its first write, and that line already fails for staff, so I'm not counting it as a blocker. |
| 2 | Live run read rethrown at once instead of deferred | 1 test fails ("a companion with no record yet …") |
| 2 | Live `mirrorRuns` failure rethrown at once | 2 tests fail (unit "review 2, C" and the Postgres companion-ledger test) |
| 3 | `shop.artwork.updated` put back into `RUN_FACT_EVENTS` | 1 test fails ("a title, price or image edit … costs no run reads") |
| 4 | Swap-store `artworkId` guard removed | shop-api "never swaps a print for one of another run …" fails |

Re-running the reviewer's scenarios on the head:
- A/A2: a frame removed after the sale leaves `LAX_Prints` in place, and no event is `fatal`.
- J: a held size change refuses nothing.
- C: a missing companion ledger still lets dispatch, framing and the main run be written, then the delivery is retried.
- I, D, R and G pass.

### My own adversarial sequences (not committed)

After each step I checked that `runSaleWrite(lax, record)` and `liveLedgerWrite(...)` both return no write, meaning Zoho's `LAX_First_Sale`, `LAX_Highest_Number_Allocated`, `LAX_Allocated_*`, `Print_Sold` and ledger actuals (including `Held_For_Collector`) all match LAX. All 6 sequences pass:

1. A sale, then a second order's sale, then a late duplicate paid event, a refund (`shop.edition.released`), a `shop.editions.allocated` pass and a duplicated listing event. Zoho is in step after every step, and the last two passes write nothing.
2. The main record is busy and the companion ledger is missing at the same time. The first try retries. The second finishes the main run and retries for the ledger. Once the ledger exists, both runs are in step and the companion SKU hangs from `7002`. One more delivery writes nothing.
3. Dry run over sale, refund and both listing events: zero Zoho writes.
4. A frame removed in Zoho but held by the sync, then a new sale of it: the SKU is still written.
5. A frame removed on both sides, then a new sale: `fatal` for staff, and the run's facts stay in step.
6. An open run: a batch added, the original sold via listing events only, then a LAX sale. `Held_For_Collector` goes 5 → 0, and a final full pass writes nothing.

### Other properties

- **Concurrent orders:** reads and writes happen under the catalogue sync's record lock, and LAX is re-read inside it. A busy record is retried, never waited for.
- **One owner per field:** when the step is live, the old main-run ledger write is skipped for every line that has a run, including deferred ones. Live also requires the group mirror to be `dry_run`, so it cannot write the same ledger.
- **Defaults:** `ZOHO_ORDER_MIRROR_CATALOGUE_MODE` defaults to `off`, and `off` builds nothing. A dry-run order mirror forces the step to dry run.
- **Swaps:** the new swap-store guard matches `lockRunPrints(line.artworkId)`, so legitimate same-run swaps are unaffected.

### Migrations

This PR adds no migration, rollback SQL or grant change. `main` ends at `0413_zoho_catalogue_flip` and `0413_rollback`, and #1689 now uses `0414_shop_gallery_sale`, so there is no numbering clash. On a fresh database, `db:migrate`, the probe seed, `db:roles` and `@auction/db test -- worker-app-role` all pass (54).

### Checks run

| Check | Result |
| --- | --- |
| CI `worker-role-contract` file list, `--maxWorkers=2`, fresh DB | 691 pass (19 files) |
| Worker `src/integrations` + `src/container`, `worker_app` env, `--maxWorkers=2` | 1813 pass. 1 file fails: `crm-deal-naming-reader.integration.test.ts` (`shop_order_line_target_xor`). The PR does not touch it; this is the same pre-existing failure noted above. |
| shop-api print-fulfilment (infrastructure + application) | 31 pass |
| `@auction/artwork-register-contracts` vitest | 709 pass |
| `turbo build lint typecheck` for the worker, shop-api and contracts | 39 of 39 |
| `biome check .`, `lint:deps`, `lint:layers` | clean (the 3 existing warnings) |
| GitHub CI on `c462277a` (run 45347624542 and its companion workflows) | Green: all 35 jobs in run 45347624542 succeeded, including `build`, `test`, `worker-role-contract` and `ci-result`. The browser-gate workflows on the same head passed or were skipped by their path filters. |

Nothing below blocks merging:
- The parcel-push order of fix 1 has no test of its own (see the table above).
- A run that stays held at import keeps its orders retrying until they dead-letter. The rest of each order now reaches Zoho first.
- Finding 5 (sold versus reserved prints) still waits on the owner, as the PR says.

## Conflict resolution (after #1691)
Verdict: SHIP

Merged `origin/main` (951ab0c2, #1691) into `feat/zoho-catalogue-master-3c` with a merge commit, not a rebase. Merge commit `d9689a4a`, pushed normally on top of `c462277a`.

### What conflicted

Only `docs/integrations/zoho.md`, in one hunk: cut-over steps 9 and 10. Git merged everything else on its own, including the rest of `zoho.md` (the backoff and "flags out of order" bullets, the preflight section and table, and the PR's "Catalogue master: the order mirror" section, plus the pointer from the revert). Apart from that doc, the two PRs change no file in common. #1691 changes the catalogue sync service, its metrics, the preflight, the shop-api `master` route, persistence's `zoho-catalogue-sync` store and shop-admin. #1692 changes the order mirror, `order-run-facts`, the worker env, the contracts' `catalogue-migration` / `print-run`, the shop-api swap store, CI and the `.env` examples.

### How it was resolved

- **Step 9:** took #1691's wording, which adds "run `zoho:catalogue-cutover-preflight --before-step 9` first" and the pointer to the full-pass backoff. #1692 had not changed step 9.
- **Step 10:** kept #1691's text (run the preflight with `--before-step 10` first, plus the fallback to incremental checks and the backoff). Added #1692's last sentence after it: "Then switch the order mirror's catalogue step live ([below](#catalogue-master-the-order-mirror))". Both intents are kept, in the order an operator would follow them.
- No code changes were needed. Both PRs use the same advisory lock (`zoho_catalogue_record:<module>:<id>`, in the migration store) and the same `IZohoCatalogueRecordLock` interface, and #1691 changes neither. The 3c env refusals still check `ZOHO_PRINT_CATALOGUE_MODE`, the allow-list and `ZOHO_PRINT_GROUP_MIRROR_MODE` exactly as before.

### Evidence (on `d9689a4a`, Postgres 16 on a fresh database, Redis running, no real Zoho org)

- `db:migrate`, `seed-worker-role-contract-probes` and `db:roles` all succeed. Neither PR adds a migration.
- `pnpm turbo run build lint typecheck` for the worker and its dependencies, the contracts and their dependents, persistence, shop-api and shop-admin: 97 of 97 tasks pass.
- `npx biome check .`: 0 errors. The 3 warnings are pre-existing ones.
- `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` and `lint:admin-capability-drift` all pass.
- Tests, all run with `vitest run --maxWorkers=2`:
  - artwork-register-contracts: 709 passed (30 files).
  - persistence, full suite with Postgres: 1,178 passed and 11 skipped (186 files passed, 1 skipped). This includes #1691's `zoho-catalogue-sync.integration.test.ts` (10 of 10).
  - worker, full suite with Postgres as `worker_app` (`WORKER_ROLE_CONTRACT_REQUIRED=true`): 3,292 passed and 3 skipped, 325 of 326 files. The one failure is `crm-deal-naming-reader.integration.test.ts` (its own seed breaks `shop_order_line_target_xor`). Neither PR touches it, and it fails the same way on `main`, as noted in the PR.
  - CI's `worker-role-contract` file list on its own: 19 of 19 files, 692 of 692 tests.
  - shop-api: `env`, the `zoho-print-catalogue` routes, the register review service, and `print-fulfilment.integration` with `shop_app` (the swap store) all pass: 99 of 99.
  - Main's new tests pass beside the PR's: `catalogue-sync-service.test.ts` (36), `cutover-preflight.test.ts` (7) and `catalogue-live.integration.test.ts` (13).

### Order-mirror invariants re-checked after the merge

`order-run-facts.test.ts` (23), `order-run-facts.integration.test.ts` (13) and `zoho-catalogue-env.test.ts` (20) all pass, 56 of 56.
- **Zoho's allocated and held counts match LAX.** The Postgres tests use the real readers, the register and the advisory lock:
  - A paid order brings `LAX_Allocated_*`, `LAX_Highest_Number_Allocated` and the ledger actuals into line.
  - A refund or cancel lowers them.
  - In the open run, `Held_For_Collector` drops to 0 when the original sells while the order is being mirrored, and the sold held print stays LAX's.
  - A companion keeps its own record and ledger.
  - Concurrent orders of one run give the right totals.
- **Idempotent:**
  - A second delivery writes nothing (unit and Postgres).
  - A write Zoho refuses half way is finished by the retry without writing anything twice.
  - The busy lock retries, writes nothing meanwhile, and then catches up.
- **A full pass changes nothing:**
  - After the concurrent orders, a full pass writes nothing.
  - The 3b live write-back (`liveRunWriteBack`, `liveLedgerWrite`) finds nothing to change, so the two LAX writers do not conflict.
- **Guards:**
  - `live` is still refused in every case: during the canary allow-list, before the sync is live, with the collector-share fields off, and with the group mirror back at `follow`.
  - `off` reads nothing.

### Notes (not blocking)

- #1691's preflight `--before-step 10` does not check `ZOHO_ORDER_MIRROR_CATALOGUE_MODE`. That is fine: the worker already refuses to start that step `live` before step 10's conditions hold. A later preflight could still report it, once the step reaches its own cut-over position.
