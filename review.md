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
