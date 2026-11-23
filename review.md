Verdict: FIX FIRST

# Review of PR #1589: Open editions get a collector share with a 10 / 10 / 4 ratio per batch

Reviewed head `a3f2f90e` against `main` (`f391b695`; it also merges cleanly onto `aece38ae`, and `0409` is still the next free migration number). I did not change the PR branch.

## Checks run on the PR head

Throwaway Postgres 16 on port 55432, migrated with `db:migrate` and granted with `db:roles`. `MIGRATION_TEST_DATABASE_URL`, `DATABASE_URL_SHOP`, `DATABASE_URL_API` and `DATABASE_URL_WORKER` were set, so the role-scoped integration suites ran.

| Check | Result |
|---|---|
| `turbo build` for shop-admin, shop-api and worker | pass (37/37 tasks) |
| `biome check` + `tsc --noEmit`: shop-admin, shop-api, shop-domain, shop-contracts, artwork-register-contracts, db | pass |
| `vitest --maxWorkers=2` shop-domain / shop-contracts / artwork-register-contracts | 1379 / 131 / 340 passed |
| `vitest --maxWorkers=2` shop-admin | 1993 passed (182 files) |
| `vitest --maxWorkers=2` shop-api (DB integration included) | 3759 passed, 14 skipped, 1 file failed in the full run. The failure was `shop-checkout-express.integration.test.ts` hitting `tuple concurrently updated` in `applyApplicationRoleGrants`, because another suite was granting roles on the same cluster. Run on its own, it passes (14/14). This includes the PR's repository integration test against Postgres and the route tests. |
| `vitest --maxWorkers=2` worker | 2949 passed, 10 skipped, 1 file failed: `crm-deal-naming-reader.integration.test.ts`, whose fixture violates `shop_order_line_target_xor`. That file is unchanged from `main`, and it fails the same way on #1588's head. The print-group and order-fulfilment reader integration tests pass as `worker_app`. Biome and tsc pass. |
| `vitest --maxWorkers=2` db (`migration-0409*`, `migration-journal`, `migrate-roles`, the api_app / worker_app / shop_app role contracts) | 187 passed. The whole db package: 1098 passed, 432 skipped. |
| `db:verify-migration-pair 0409_open_edition_collector_share` | pass |
| Playwright (my own run, not committed): the run form and the Add prints dialog at 1280 px and 375 px, light and dark. States: default, open with no linked original, linked but unsold, sold, migrated 0 / 50 / 50, ratio error, ratio + first-batch errors, custom limited (with and without an error), and the dialog before and after the sale. | No horizontal overflow and no page errors in any of the 44 screenshots. The open-edition rows use the same `AllocationRows` component as the custom limited run: same labels, input widths and bars, and the same error styling (red outlines, total and message). Dark mode is legible. At 375 px the bars wrap under each row, in the form and in the dialog. |

## What is right

- **Split.** `divideOpenBatch` (`packages/shop-domain/src/edition-run.ts`) does largest remainder in integer arithmetic. The parts always add up to N, ties go collector → artist → LAX, and the result is deterministic. There is a brute-force test that a migrated `0 / pct / 100−pct` ratio reproduces the old `Math.round` split.
- **Collector held until the sale.** `allocateOpenBatch` moves the collector's part into LAX with `heldForBuyer`. `planOpenEditionBatch` writes each print row with its `allocation` (`original_buyer_entitlement` / `artist` / `lax`) and `held_for_buyer`. So the worker's `drizzle-print-group-facts.reader.ts`, which counts rows by `allocation`, feeds `Collector_Allocation` / `Artist_Allocation` / `LAX_Allocation`, and the order mirror feeds the ledger buckets, with no worker change. That matches #1574 §1.3 (held prints count as LAX). Earlier batches are never touched, and the original-sale writer only re-owns `original_buyer_entitlement` rows, so held LAX prints stay LAX's.
- **One SKU mapping.** `printAllocationCode` (`packages/artwork-register-contracts/src/print-sku.ts:49`) is now the only `ALLOC` map, and the worker's planner uses it.
- **Ownership.** Portfolio and payout follow `owner_party_id` (`drizzle-portal-portfolio.repository.ts`, `drizzle-payment-event.processor.ts`), which the batch insert sets from the same allocation. There is no second copy of the split: batches store their counts, and rows store their bucket.
- **Migration.** It is additive. The checks are added `NOT VALID` and then validated, the backfill touches open runs only, and the journal entry `idx 401` / `when 1813579200000` follows 0408. The migration-journal test, the pair verifier and the role contracts pass. No new tables, so no new grants. The worker reader still works as `worker_app`, and it reads no new columns.
- **#1574 alignment.** The ratio is edited in Shop Admin. The per-batch logic takes the ratio as data, wherever it comes from (`allocateOpenBatch(parts, { known })`). So when PR 4 makes the field read-only "Managed in Zoho", the batch code does not change.

## Blocking findings

1. **Adding a batch or changing the ratio never re-runs the print-group mirror, so Zoho goes stale.** The mirror runs only on `shop.editions.allocated` or `shop.artwork.updated` (`packages/types/src/zoho-mirror.ts:37-39`).
   - `createAddOpenEditionStockService.apply` (`apps/shop-api/src/application/edition-runs/add-open-edition-stock.service.ts:50-118`) has `tx.events` available but appends only an audit row (`:94`).
   - `PUT …/run` in `create-edition-run.service.ts` (the `changed` branch at `:142` and the audit at `:170`) emits nothing either.
   - Today, after a staff member adds a batch, the group's `Total_Edition_Quantity`, `Collector_Allocation`, `Artist_Allocation` and `LAX_Allocation` in Zoho keep their old values until some unrelated event for that listing happens. On an open edition that may be never: `create-prints-from-original` and artwork import are the only producers.
   - This PR adds a whole new bucket (collector) that only a batch can create, so the stale counts now show a wrong split, not just a low total. The task explicitly requires that the batch/split change emits whatever re-runs the print-group mirror.
   - **Fix:** in `apply()`, append `shop.editions.allocated` with `aggregateId = artworkId`, as `create-prints-from-original.service.ts:89` does. Do the same when an open run's ratio is saved, which is what #1574's Open plan (§1.2, ratio as the `*_Allocation` plan) will read. Add a service test that asserts the event.

2. **New data cannot be read by the previous release, which breaks the "compatible with the running release" and rollback claims** (`0409_open_edition_collector_share.sql:14`, `0409_rollback.sql:1-9`).
   - `edition-run-columns.ts:83-84` saves every open run (new ones, and any migrated run the new editor re-saves) with `open_default_artist_pct = NULL`. The previous release's `mainSpecFromColumns` throws `corrupt(..., "an open run has no default split")` for such a row. During the deploy overlap, and in the documented rollback window ("Roll the release back first", then run SQL), the old release therefore fails run detail, the editor and Add prints for those runs.
   - Order edition snapshots now store `run: { type: "open", ratio }` under the unchanged `EDITION_SNAPSHOT_VERSION = 1` (`packages/shop-domain/src/edition-snapshot.ts:33`). On `main`, `readEditionSnapshot` calls `assertValidOpenSplit(spec.defaultSplit)`, which throws a `TypeError` on `undefined.artistPct`. Only `ShopDomainError` is caught there, so the error propagates. I reproduced this by running `main`'s `readEditionSnapshot` on a `{ type: "open", ratio }` snapshot, and it threw `TypeError: Cannot read properties of undefined (reading 'artistPct')`. After a code rollback, every order line and LAX Account portfolio entry (`order-line-edition.ts`, `drizzle-portal-portfolio.repository.ts:285`) for an open-edition print bought under the new release throws. `0409_rollback.sql` cannot repair JSON snapshots.
   - **Fix:**
     - Keep writing `open_default_artist_pct` for open runs, as the artist's share rounded (collector folded into LAX, as the rollback already computes), so the old reader keeps working.
     - Either write `defaultSplit` next to `ratio` in the snapshot (the new reader already prefers `ratio`), or bump the snapshot version so the old reader returns `null` instead of throwing.
     - Update the rollback note.

## Non-blocking findings

3. **The wording differs from the decided label.** The decision and #1574 (§1.3, PR 4's Playwright check) say "held for the collector". The stock table says "Held for buyer" (`apps/shop-admin/src/components/artworks/edition-runs/open-stock-card.client.tsx:51`), and the toast says "held for the buyer" (`add-prints-dialog.client.tsx:107`). Use "Held for the collector" so it matches the label the PR 4 test will look for.
4. **The Add prints dialog has no error summary when two fields fail.** For example, a wrong split and no storage location show two inline errors and no summary (verified in Playwright). That breaks the "2+ errors: summary + inline" rule. The dialog had no summary on `main` either, so this is not a regression. But `docs/design/open-edition-collector-share.md:71` says the dialog's errors also show "in the run form's summary", which is not true. Either add `FormErrorSummary` to the dialog when there are 2 or more errors, or correct the note.
5. **The run form's summary also appears for a single error.** With only `openRatio` failing, the summary still shows (`runErrorSummary`, `apps/shop-admin/src/lib/edition-run-form.ts:326`). That is the existing behaviour for `allocation` on limited runs (staff standard FRM-4), so the PR is consistent with the existing allocation fields. It does not match the "one field: inline only" rule. Leave it as is, or change both forms together.
6. **The schema accepts unused fields on any run type.** `AdminMainRunInputSchema` is now a flat object (`packages/shop-contracts/src/edition-run-admin.ts:74-89`), so `{ type: "lax_standard", ratio: … }` and similar are accepted, and the extra fields are silently ignored. `mainRunSpec` rejects missing fields but not stray ones. This is harmless, but a short check (reject fields that do not belong to `type`) would keep the contract strict. The removeAdditional + union bug the PR fixes is real, and the PR flags it for other bodies (edition-facts). That deserves its own issue.

## Fixes after review

Commits on `feat/open-edition-collector-share`: `804df1b5` (fixes), `fb903dc9` (merge of `origin/main` `aece38ae`; `0409` is still the next free migration), `23bf269e` (integration test). The owner rules are unchanged: 10 / 10 / 4 default ratio, editable per run; largest remainder per batch; the collector's part is held by LAX until the original sells; new batches only; existing runs get collector 0; every print row stores its bucket.

1. **Blocking: adding a batch or changing the ratio never re-ran the print-group mirror** → `804df1b5`.
   - New `application/edition-runs/print-group-mirror.ts` `requestPrintGroupMirror(tx, artwork, editionCount)` appends `shop.editions.allocated` (`aggregateType: shop_artwork`, `aggregateId: artworkId`, payload `{ schemaVersion: 1, importKey, editionCount }`), the same shape `create-prints-from-original` uses. The worker's group trigger keys on `aggregateId`.
   - `add-open-edition-stock.service.ts` `add()` raises it after each batch (`editionCount` = batch size). The first batch inside `record()` is already covered by the caller's own `shop.editions.allocated`.
   - `create-edition-run.service.ts` `replace()` raises it whenever the stored run changed (`!sameRun`): a replanned limited run (`editionCount` = prints created), or an open run's new ratio (`editionCount` 0). Saving the same run again raises nothing.
   - `RunArtwork` now carries `importKey` (Drizzle `lockArtwork` and the in-memory store).
   - Service test "re-runs the Zoho print group mirror when a batch is added or the ratio is saved" checks the batch event, the ratio event and that an unchanged save raises nothing.
2. **Blocking: the release before could not read new data** → `804df1b5`, `23bf269e`.
   - `edition-run-columns.ts` writes `open_default_artist_pct` on every open run again, from the new `artistPctFromOpenRatio` (shop-domain): the artist's share, rounded, with the collector's part folded into LAX's (10 / 10 / 4 gives 42). This is the same value `0409_rollback.sql` computes. This release still reads the ratio first. Unit test (`edition-columns.test.ts`) and Postgres integration test (`drizzle-edition-run.integration.test.ts`: the row stores `42, 10, 10, 4` and reads back as the ratio).
   - Order snapshots: `createEditionSnapshot` stores the run through the new `toStoredRunSpec`, so an open run (also inside a companion) carries `defaultSplit: { artistPct, laxPct }` next to `ratio`. `EDITION_SNAPSHOT_VERSION` stays 1. `upgradeStoredRunSpec` keeps the ratio and drops the percent when both are present. Tests in `edition-snapshot.test.ts`. Checked against `main`'s built `readEditionSnapshot`: the new snapshot reads without error (old reader uses `defaultSplit`), whereas the ratio-only shape still throws `Cannot read properties of undefined (reading 'artistPct')`, which is the failure this fixes.
   - Rollback note in `0409_rollback.sql` and design doc rules 6 and 7 updated: the percent and snapshot split are already written, so no snapshot repair is needed.
3. **Wording** → `804df1b5`. Stock table column "Held for the collector"; toast "…, N held for the collector".
4. **Add prints had no error summary for 2+ errors** → `804df1b5`. The dialog renders `FormErrorSummary` (focus moves on each failed submit) when two or more fields fail; one error stays inline only. Design doc corrected. Component test added.
5. **Run form summary for a single error**: left as is, consistent with the limited run's `allocation` (FRM-4), as the review allows.
6. **Stray run fields accepted** → `804df1b5`. `mainRunSpec` refuses fields that do not belong to the type (`size`/`allocation` only on custom limited, `ratio`/`defaultArtistPct` only on open), e.g. "A LAX standard run takes no ratio". Service test added. The separate removeAdditional + union issue for other bodies is not changed here.

### Checks (PR head `23bf269e`, throwaway Postgres 16 on 55432, migrated with `db:migrate`, `db:roles` applied)

| Check | Result |
| --- | --- |
| `turbo build` shop-api, shop-admin, worker deps; shop-admin `next build` | pass |
| `tsc --noEmit` + `biome check`: shop-api, shop-admin, worker, shop-domain, shop-contracts, db, artwork-register-contracts | pass |
| shop-api `vitest --maxWorkers=2` (full, DB integration) | 348 files, 3776 tests pass |
| shop-admin `vitest --maxWorkers=2` | 182 files, 1993 tests pass (+1 dialog test after) |
| shop-domain `vitest` | pass (1379 before the 2 new snapshot tests; snapshot file 21/21) |
| db `vitest` `migration-0409*`, `migration-journal`, `migrate-roles` | 4 files, 89 tests pass |
| `db:verify-migration-pair 0409_open_edition_collector_share` | pass |
| worker `vitest --maxWorkers=2` | 2991 pass, 10 skipped; 1 file fails: `crm-deal-naming-reader.integration.test.ts`, the same failure the review found on `main` (unchanged file) |
| Playwright on a temporary, uncommitted preview page (`next dev`), light, dark, 375px | Stock card shows "Held for the collector"; Add prints with a wrong split and no storage shows the summary and both inline errors; no horizontal overflow, no page errors. Screenshots not committed. |

## Changes for revised design

Commit `08779b12` on `feat/open-edition-collector-share` (after merging `origin/main` `48eee113` in `fd990bad`; `0409` is still the next free migration, so it is edited in place rather than followed by a new one). This brings the PR in line with the revised design in #1574 (`docs/design/zoho-catalogue-master.md` §1.3, §1.4) and the owner decisions of 2026-11-22.

### What changed

1. **Cumulative apportionment, not per batch.** `divideOpenBatch` (largest remainder per batch) is replaced by `apportionOpenPrints(ratio, given, quantity)` in `packages/shop-domain/src/edition-run.ts`.
   - Each print, one at a time, goes to the holder with the largest shortfall, `part × n − sum × given`, compared exactly as integers. Ties go collector → artist → LAX. A holder with part 0 never gets a print. Nothing is ever taken back.
   - `openPeriodTotals(batches)` reads the running totals back from the stored batches. The collector's total counts the prints LAX holds for them.
   - A batch is now only "how many". `POST …/stock-batches` takes `{ quantity, custody, storageLocation? }`. The split the previous LAX Admin sent is still accepted during the deploy, but only its total is used, so no batch can step off the ratio. Sending both is refused.
   - **Ratio periods.** `shop_artwork.open_ratio_period` is incremented by `saveRun` when an open run's ratio changes. Each batch records its `ratio_period`. New prints are apportioned against the current period only. Saving the same ratio again starts nothing.
2. **Default 10 / 10 / 4, editable per run.** Unchanged. The run form's description now explains the running totals.
3. **Held for the collector, then transferred when the original sells.** `apps/shop-api/src/infrastructure/edition-runs/collector-transfer.ts` is called from `assignOriginalSaleInTransaction`, inside the sale's transaction. The decision is `planCollectorTransfer` in the shop domain.
   - Held prints are locked `FOR UPDATE`, so a checkout cannot take one halfway through.
   - Held prints **not yet sold** become the collector's: `allocation = original_buyer_entitlement`, owner = buyer, `not_authorised`.
   - Held prints **already sold, or committed to an order** (`reserved` / `held`) stay LAX's.
   - Either way the mark is cleared and `shop_edition.collector_hold_ended_at` is set. The check is `held ⇒ lax and not ended; ended ⇒ lax or collector`.
   - Each run gets one `shop_admin_audit` row (`transfer_held_prints_to_collector`, with the stock refs transferred and kept) and `shop.editions.allocated`.
   - Idempotent: only prints still marked held are read. A replayed sale or a second call changes nothing (integration test).
   - LAX Admin's stock card shows "Held for the collector" while the original is unsold and "Transferred" ("To the collector when the original sold") after.
4. **Zoho.**
   - `Print_Products` gets `Open_Ratio_Collector` / `Open_Ratio_Artist` / `Open_Ratio_LAX` from the run's ratio. For a run saved by the previous release, these come from its percent, with collector 0.
   - The `*_Allocation` fields stay numbered-only. For open runs they are no longer written: null is left out of the upsert, never blanked. The catalogue migration (#1574 §4.2) clears the old values.
   - `Edition_Ledgers.Held_For_Collector` is a separate count: prints held and not sold. It is 0 once the original sells. The order mirror also refreshes it when LAX sells a held print, because a sale does not re-run the group mirror.
   - The new fields are read and written only with `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS=on` (default `off`). Until the Zoho admin creates them, COQL would otherwise fail with the invalid-field error and stop the live mirror. The flag is documented in `docs/integrations/zoho.md`.
5. **One physical spec per run.** Unchanged and stated in the design doc. Size and paper live on `shop_artwork`, and a batch carries neither.
6. **Existing runs keep collector 0, with no silent change.**
   - The 0409 backfill is unchanged (`0 / pct / 100 − pct`), and no print is moved.
   - Existing batches are period 0, so their history counts toward the running totals. A run whose old per-batch rounding left one holder ahead now gives the next prints to the other holders until the totals match the ratio again. Add prints shows this before staff confirm. This is a deliberate reading of "running total per holder for the run". The alternative, starting existing runs in a fresh period, would keep the old imbalance forever. It is a one-line change in the migration if the owner prefers it.
7. **Migration and grants rules.**
   - 0409 adds `open_ratio_period`, `ratio_period` (integer, default 0, metadata-only) and `collector_hold_ended_at`. The extended `shop_edition_held_for_buyer_ck` is added `NOT VALID`. The rollback drops all three.
   - The journal entry (`idx 401`, `when 1813579200000`) is unchanged.
   - The worker's column-level SELECT grants gain `shop_artwork.open_ratio_*` and `open_default_artist_pct` (print group reader), and `shop_edition.held_for_buyer` and `listing_status` (print group and order fulfilment readers), in `migrate-roles.ts`. `migrate-roles.test.ts` and the worker role contract cover them.
   - `db:verify-migration-pair 0409_open_edition_collector_share` passes.

### Note on #1574's example

§1.3 lists the 10 / 10 / 4 sequence as `C A L C A C A C A C A L …`, but its own rule gives print 10 to LAX. At n = 10 with totals 4 / 4 / 1, the shortfalls are 4 / 4 / 16, which gives `C A L C A C A C A L C A …`. The running totals it lists (1/0/0, 1/1/0, 1/1/1, 2/2/1, **4/4/2**, 10/10/4) match the rule and contradict the letters it prints, so the tests assert the rule and the totals. #1574's letter string should be corrected.

### Tests added

- **Pure domain** (`edition-run.test.ts`, 104 tests pass):
  - the bound (less than 1 print) on every running total, over 728 ratios × 1,000 prints;
  - the largest gap at 10 / 10 / 4 is exactly two thirds of a print;
  - ties (C A L; A L; C L);
  - small batches 1, 2 and 3, alone and repeated, and 10 × 1 = 1 × 10;
  - any batch split gives the same sequence;
  - a part-0 holder never gets a print, and history is never taken back;
  - a new period;
  - a migrated run keeps collector 0;
  - `openPeriodTotals` round-trips;
  - transfer on sale (unsold → collector, sold / reserved / held → LAX, prints that were never held are untouched);
  - idempotency of the plan;
  - hold states.
- **Service** (in-memory): cumulative batches 1, 1, 1, 2, 3, 2 add up to one batch of 10; a ratio change starts period 1 and moves nothing; a legacy run keeps collector 0; the audit records the period and ratio.
- **Postgres**:
  - the transfer on a real original sale: OE-0001 sold and OE-0002 reserved stay LAX's, OE-0003 and OE-0004 go to the collector, the other prints are untouched, one audit row, the mirror event;
  - a second call and a replayed sale are no-ops;
  - the next batch goes to the collector;
  - the ratio period increments in Postgres;
  - 0409 checks for the hold end and period defaults.
- **Worker mirror**:
  - `Open_Ratio_*` is written for open runs and not for numbered ones;
  - `*_Allocation` is left out for open runs;
  - a ratio change rewrites the ratio;
  - `Held_For_Collector` is counted and drops to 0 after the sale;
  - nothing new is read or written with the flag off;
  - COQL columns follow the flag;
  - the order mirror's `ledgerCounts`;
  - the reader reads the ratio, the held-unsold count and the percent fallback as `worker_app`.
- **Forms**:
  - `stock-batch-form` (quantity only, apportionment text with period totals, batches of 1, migrated ratio, errors, body);
  - the Add prints dialog (split shown and not typed, batch of 1 after 1 / 1 / 0 goes to LAX, the 2+ error summary, body `{ quantity }`, toast);
  - the run form (first batch sends `quantity`);
  - stock facts (held and transferred tiles).

### Checks (PR head `08779b12`, throwaway Postgres 16 on 55432, `db:migrate` + `db:roles`)

| Check | Result |
| --- | --- |
| `turbo build` shop-admin (`next build`), shop-api, worker | pass (37/37) |
| `tsc --noEmit` shop-domain, shop-contracts, db, shop-api, shop-admin, worker; `biome check` on all changed packages | pass |
| shop-domain / shop-contracts / artwork-register-contracts `vitest --maxWorkers=2` | 1396 / 131 / 340 pass |
| shop-admin `vitest --maxWorkers=2` | 183 files, 2005 tests pass (+3 vm tests after) |
| shop-api `vitest --maxWorkers=2` (full, DB integration) | 3779 of 3780 passed in the full run. The 1 failure was `edition-runs.integration.test.ts` "authorises unnumbered open edition prints", which relied on a hand-typed 4 / 0 split that the new rule no longer honours. I fixed it to use ratio 0 / 1 / 0. The re-run of both edition-run integration files passes 23/23, including the new transfer and period tests. |
| worker `vitest --maxWorkers=2` | 3009 passed. My new reader integration test first failed on a fixture constraint (`run_role 'companion'` needs a main run). After the fix, `zoho/fulfilment` passes 12 files and 119 tests. `crm-deal-naming-reader.integration.test.ts` still fails (`shop_order_line_target_xor`), as on `main` and in both earlier rounds. |
| db `vitest` `migration-0409*`, `migration-journal`, `migrate-roles`, worker / shop / api role contracts | 7 files, 190 pass |
| db `vitest` (whole package, same shared DB after the app suites) | 1512 passed, 11 failed in 7 files: old migration rollback tests (0246, 0257, 0261, 0386, 0404, 0407) and the collection-reminder backfill. These fail because of rows other suites left in the shared database (for example "artwork_location_move holds moves"). On a fresh migrated database those 7 files pass (97/97). They are not caused by this PR. |
| `db:verify-migration-pair 0409_open_edition_collector_share` | pass |
| Playwright on a temporary, uncommitted preview page (`next dev`): stock card held and after sale, Add prints (default and a batch of 1 after 1 / 1 / 0), run form open edition; 1280 px and 375 px, light and dark (20 screenshots) | No horizontal overflow and no page errors. The dialog shows "10 prints: 4 buyer of the original (held by LAX until the original sells), 4 artist, 2 LAX…" and "1 print: 0 artist, 1 LAX". At 375 px "Transferred to the collector" was cut off in the two-column stat grid, so the tile is now "Transferred" with the hint "To the collector when the original sold". Screenshots not committed. |

### Open for the owner

- Whether existing open runs should count their history (as built) or start a fresh period at deploy (point 6).
- Turning on `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS` after the #1574 §5 fields exist in the sandbox, then in production.
- `Total_Edition_Quantity` is still written for open groups (the count of prints). #1574 says it should be blank for `Open`. This was not in this round's decisions, so it is left for the catalogue migration.

## Final recheck

Verdict: FIX FIRST

Rechecked PR head `08779b12` against the revised design in #1574 (`docs/zoho-catalogue-master` at `dc81da5b`, §1.3 and §1.4) and the owner decisions of 2026-11-22. It merges cleanly onto today's `origin/main` (`4e15f051`), and `0409` is still the next free migration. I did not change the PR branch.

### Owner decisions, one by one

| Decision | Status |
| --- | --- |
| Default ratio 10 / 10 / 4, editable per run | Met. `DEFAULT_OPEN_RATIO = LAX_STANDARD_ALLOCATION`; the run form edits it through the same `AllocationRows` as a custom limited run. |
| Cumulative largest-shortfall apportionment; ties collector → artist → LAX; never take back; running totals within one print, within one ratio period | Met. `apportionOpenPrints` (`packages/shop-domain/src/edition-run.ts`) compares `part × n − sum × given` exactly, uses a strict `>` over `RATIO_TIE_ORDER`, skips part-0 holders, and only ever adds. `openPeriodTotals` rebuilds totals from stored batches; `saveRun` bumps `open_ratio_period` only on a different ratio. I re-derived 10 / 10 / 4 by hand: print 10 goes to LAX (shortfalls 4 / 4 / 16), so the PR's note that #1574's letter string is wrong is correct (its totals 4/4/2 at n = 10 agree with the PR). |
| Held for the collector while the original is unsold | Met, except for the race in finding 1. `allocateOpenBatch` makes the collector's part LAX prints with `held_for_buyer` until `findRunCollector` sees an `assigned` original sale. |
| Unsold held prints transfer to the collector on sale, atomically, audited and idempotent; sold ones stay LAX's | Mostly met. `transferHeldPrintsToCollector` runs inside `assignOriginalSaleInTransaction`, locks held prints `FOR UPDATE`, writes one `shop_admin_audit` row per run and `shop.editions.allocated`, and reads only prints still marked held, so a replay is a no-op. Two gaps: findings 1 and 2. |
| Zoho `Open_Ratio_*` and `Edition_Ledgers.Held_For_Collector` | Met, behind `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS` (default `off`, so COQL does not ask for fields Zoho does not have yet). The print group mirror writes the ratio, with the percent fallback for legacy rows (collector 0). The ledger counts held prints not yet `sold`, from both the group mirror and the order mirror. |
| `*_Allocation` numbered-only | Met for writes: open runs send `null`, which `differingFields` skips and `withValues` drops, so nothing is written or blanked. Old values on existing open groups stay until the catalogue migration (#1574 §4.2), as the PR says. |
| Existing runs collector 0 | Met. The 0409 backfill is `0 / pct / 100 − pct`; nothing moves. Period 0 history counts, which is the documented choice still open for the owner. |
| Migration journal and grants | Met. Journal `idx 401`, `when 1813579200000`, after 0408. `db:verify-migration-pair 0409_open_edition_collector_share` passes. Live probes after `db:roles`: `worker_app` can read `shop_artwork.open_ratio_*`, `open_default_artist_pct` and `shop_edition.held_for_buyer`, `listing_status`, and still cannot read `collector_hold_ended_at` or any whole Shop table. `shop_app` can read and update the new columns and insert batches and audit rows; `api_app` has no access to any of them, as on `main`. One thing to know for operations: the 0409 rollback drops the new columns, so after a rollback and re-apply, `db:roles` must run again. I hit exactly this when the 0409 round-trip test ran on the shared database before the worker role contract (4 contract failures, all green after `db:roles`). |
| Staff UI matches the limited-edition fields, light / dark / 375 px | Met, with nits 4 and 5. Screenshots below. |

### Blocking findings

1. **A batch added while the original's sale is being assigned leaves its collector prints held forever.**
   - Where: `add-open-edition-stock.service.ts:86` (`findRunCollector` reads the sale status, no lock on the sale) and `drizzle-original-sale.writer.ts:99` (`runsOfOriginal` is read without `FOR UPDATE`).
   - Adding a batch locks the run's `shop_artwork` row (`drizzle-edition-print.store.ts:91`). Assigning the sale never takes that lock: it locks only the held prints that already exist, and it updates the original's row, not the run's. Both run at READ COMMITTED.
   - Interleaving:
     1. Batch tx locks the run and calls `findRunCollector`. The sale is not `assigned` yet, so it returns null.
     2. Sale tx reads the held prints `FOR UPDATE`. The batch's rows are not inserted yet, so it cannot see them. It transfers the prints it can see, sets the sale `assigned` and commits. Nothing blocks it.
     3. The batch tx inserts its collector part as `held_for_buyer = true` LAX prints and commits.
   - Result: the sale is assigned, but these prints stay held. Nothing ends the hold later, because the transfer runs only when the sale is assigned. The collector never gets them, `Held_For_Collector` never reaches 0, and LAX keeps selling them as its own. This breaks the owner's "transfer atomically on sale" rule. The window is small (staff adding prints in the same moment the sale is assigned), but the damage is permanent and silent.
   - **Fix:** in `assignOriginalSaleInTransaction`, read `runsOfOriginal` with `.for("update")` before the held-print select. The batch path already takes the same row lock first, so the two then run one after the other. If the batch goes first, the sale's held-print select (a new statement, so a new snapshot) sees its rows. If the sale goes first, `findRunCollector` sees `assigned` and gives the prints straight to the buyer. The lock order is the same in both paths (run row, then edition rows), so there is no new deadlock. Add an integration test that holds the batch transaction open between `findCollector` and the insert while the sale is assigned.

### Non-blocking findings

2. **A held print in an abandoned checkout is lost to the collector.** `HELD_PRINT_SOLD_STATES` (`edition-run.ts:411`) treats `reserved` and `held` (in an order, not paid) as sold. The transfer clears their mark and they stay LAX's. If that checkout expires or the order is cancelled, the print goes back on sale as LAX's own. The owner rule is "unsold held prints transfer; sold ones stay LAX's", and such a print was never sold. Keeping it LAX's avoids changing a line in someone's checkout, which is reasonable, but it is a choice the owner has not made. Either get the owner to agree and write it in the design doc, or leave `reserved` / `held` prints marked held and transfer them when the reservation is released.
3. **`Total_Edition_Quantity` is still written for open groups.** #1574 §1.3 says it is blank for `Open`. The PR leaves this to the catalogue migration, as it already says. No action in this PR, but it should be tracked.
4. **The stock table header is too wide.** In a 736 px card at 1280 px, "Buyer / Artist / LAX" measures 115 px in a 100 px column and runs into "Collector's part" (`open-stock-card.client.tsx:44`). Shorten it, for example to "Split" with the order in the cell's `aria-label`, or let the column grow. Also, after the sale, the "Collector's part" cell still says "4 held by LAX" for a batch whose prints were transferred. That is correct as history but easy to misread. "4 held at the time" or a tooltip would be clearer.
5. **The copy repeats itself and mixes names.** In Add prints, "held by LAX until the original sells" appears three times: in the split text, in the hint and in the footer paragraph. The hint also shows for a legacy 0 / 50 / 50 ratio, where nothing is held. The dialog and run form say "buyer of the original", while the stock table says both "Buyer" and "Collector's part". The limited-run rows use "Buyer of the original", so keep that, and use "collector" only in the "Held for the collector" label the design names.

### Checks (PR head `08779b12`; throwaway Postgres 16 on 55432, `db:migrate` + `db:roles`, role logins for `shop_app` / `api_app` / `worker_app`)

| Check | Result |
| --- | --- |
| `turbo build` shop-admin (`next build`), shop-api, worker | pass (37/37) |
| `tsc --noEmit`: shop-domain, shop-contracts, db, artwork-register-contracts, shop-api, shop-admin, worker | pass |
| `biome check` on the 81 changed TS / JSON files | pass |
| `lint:layers`, `lint:deps`, `lint:admin-capability-drift`, `lint:ui-guardrails`, `lint:client-boundary` | pass |
| shop-domain / shop-contracts / artwork-register-contracts `vitest --maxWorkers=2` | 1396 / 131 / 340 pass |
| db `vitest`: `migration-0409*`, `migration-journal`, `migrate-roles`, role contracts (worker, api, shop) | 187 of 191 passed in the first run. The 4 failures were all in `worker-app-role.contract.test.ts`, caused by the 0409 round-trip test dropping the granted columns on the shared database. After `db:roles`, that file passes 49/49. |
| `db:verify-migration-pair 0409_open_edition_collector_share` | pass |
| shop-api `vitest --maxWorkers=2` (full, DB integration) | 3780 of 3781 pass. 1 timeout in `admin-editorial-links.routes.test.ts` (18 s, under load). It is unrelated to this PR and passes 31/31 on its own. `edition-runs.integration.test.ts` (transfer, replay, period) and `drizzle-edition-run.integration.test.ts` pass. |
| worker `vitest --maxWorkers=2` | 3010 pass, 10 skipped. 1 file fails: `crm-deal-naming-reader.integration.test.ts` (`shop_order_line_target_xor`), the same failure as on `main` in every earlier round. Both fulfilment reader integration tests pass as `worker_app`. |
| shop-admin `vitest --maxWorkers=2` | 183 files, 2004 tests pass |
| Playwright on a temporary, uncommitted preview page (`next dev`): open run (default, errors, unlinked, legacy 0 / 50 / 50 locked editor), custom limited with error for comparison, stock card held and after the sale, Add prints (default, after 1 / 1 / 0, original sold, legacy ratio, storage error); 1280 px and 375 px, light and dark (48 screenshots) | No horizontal page or dialog overflow, no page errors. The open ratio rows match the limited allocation rows in labels, input widths, bars, error outlines and the total line, in both themes. At 375 px the bars wrap under each row. The "Held for the collector" tile shows before the sale and "Transferred" after. Header overlap: see finding 4. Screenshots not committed. |

### What has to happen before merge

Finding 1: lock the runs of the original in the sale assignment, and add the concurrency test. Findings 2 to 5 can follow, but finding 2 needs the owner's yes or a change.

## Fixes after final recheck

Commits on `feat/open-edition-collector-share`:
- `19a8e185`: the fixes.
- `4e5c75f4`: merge of `origin/main` (no rebase, no force push).
- `1550376f`: migration renumber.

The PR head is now `1550376f`.

### Finding 1 (blocking): a batch racing the sale assignment left prints held forever. Fixed.

- **The lock.** `assignOriginalSaleInTransaction` (`drizzle-original-sale.writer.ts`) now takes the row lock before anything reads prints. It locks the original's `shop_artwork` row and the rows of every run made from it, in one `SELECT … ORDER BY id FOR UPDATE`.
  - Add prints takes the same lock first on the run, through `lockArtwork`.
  - Create prints takes it first on the original, then creates the run.
  - Id order matches the bulk-visibility lock, so no new lock cycle is added.
- **Runs created while the sale waits.** The runs of the original are then read again with `FOR UPDATE` in a new statement. A run that Create prints committed while the sale waited on the original is read and locked too.
- **Outcome of the race.** A racing batch now either:
  - commits first, and its held prints are read and transferred by the sale's next statement; or
  - waits on the run lock, then `findRunCollector` sees the sale `assigned` and gives the collector their part directly.
- **Test.** `edition-runs.integration.test.ts`, "transfers a batch added while the original's sale is being assigned".
  - It wraps the edition-run unit of work so the batch transaction stops after `findCollector` has returned null and before it inserts.
  - While the batch is stopped, it starts `completePaidAndAssign`.
  - It checks that the sale has not finished 500 ms later, because it is blocked on the run lock.
  - It then lets the batch go and waits for both. No print stays held, and every held print of both batches is the collector's.
- **The test fails without the fix.** With the writer reverted to `08779b12`, the sale finishes during the wait, and the test fails on `expect(saleDone).toBe(false)`.

### Finding 2: a held print in an abandoned checkout was lost to the collector. Changed to transfer it on release.

- **Domain.** `planCollectorTransfer` (shop domain) now returns three lists:
  - `transfer`: not sold and not in an order;
  - `keptByLax`: `sold` only;
  - `awaitingOrder`: `reserved` or `held`, that is, in an unpaid checkout or an order hold.
  `HELD_PRINT_SOLD_STATES` is now `["sold"]`. The new `HELD_PRINT_COMMITTED_STATES` is `["reserved", "held"]`.
- **When the original sells.** An `awaitingOrder` print keeps `held_for_buyer = true`, with no hold end. No schema or check change was needed.
- **When the order settles.** The new `settleCollectorHoldsForPrints` (`collector-transfer.ts`) runs in the same transaction, after the print's state changes:
  - when a reservation is released: `releaseReservedEditionsForOrder`, which covers checkout cancelled, expired, failed and closed for an unapplied payment;
  - when a stock hold is released (`drizzle-stock-hold.writer.ts`);
  - when a stock hold expires (`expire-holds.runner.ts`);
  - when a checkout is paid (`applyShopPayment`).
- **What it does.** It locks only the given prints that are still held.
  - If the run's original has an assigned sale, it applies the same plan with that buyer. A released print transfers to the collector. A paid print stays LAX's and its hold ends.
  - If the original is still unsold, it does nothing and the hold continues.
  - When no print is held, the cost is one indexed read.
- **Why the order of events is safe.** The sale's held-print `FOR UPDATE` and the release's row update serialise on the print row.
  - If the release runs first, the sale sees `authorised` and transfers the print.
  - If the sale runs first, the release waits, then sees the sale assigned.
- **Audit.** Each settlement writes one `transfer_held_prints_to_collector` audit row per run. It records `transferredStockRefs`, `keptByLaxStockRefs` and the new `awaitingOrderStockRefs`. It also writes `shop.editions.allocated` so Zoho follows.
  - Release and payment use the existing `order.write` / `stock_hold.write` capabilities, with system actors.
  - Idempotent: a second sale replay, or settling the same prints again, writes nothing.
- **Tests.**
  - Domain: the three lists; a released print transfers and a paid one is kept; idempotency leaves only the prints still in an order.
  - Postgres: the existing transfer test now uses two real checkouts made with `reserveEditionsForCheckoutOrder`. After the sale:
    - OE-0001 (sold) is kept by LAX;
    - OE-0002 and OE-0003 (reserved) are still held, in their checkouts;
    - OE-0004 transferred.
    `cancelShopCheckoutSession` on the first checkout then transfers OE-0002 to the collector. Paying the second (state change plus settle) keeps OE-0003 with LAX. There are 3 audit rows in total, and settling again changes nothing.
- **Documentation.** `docs/design/open-edition-collector-share.md` records the rule and the lock.
- **Remaining gap.** A reservation whose TTL lapsed while its order was already closed, and which is picked up again by another checkout without going through a release, is re-reserved as LAX's. It settles when that new order is paid or released. Every order close I found calls the release, so this only applies to orphaned reservations.
- **Not tested end to end.** Stock-hold release and expiry share `settleCollectorHoldsForPrints` and have no integration test of their own.

### Finding 3: `Total_Edition_Quantity` for open groups. No change, as instructed.

It is tracked for the catalogue migration (#1574 §4.2).

### Finding 4: stock table header too wide; transferred batches read as held now. Fixed.

- **Split column.** The column header is now **Split**.
  - Each cell shows `0 / 4 / 6` visually, with `aria-hidden`.
  - Screen readers get "0 buyer of the original, 4 artist, 6 LAX" in visually hidden text. `DataColumn.header` is typed as a string, so it cannot take an `aria-label`; the full order is in each cell's accessible text instead.
  - A `title` gives the order on hover.
- **Held line instead of a separate column.** The "Collector's part" column is gone. Its replacement, "Buyer of the original", overflowed in the same 100 px slot at the 736 px card width.
  - A batch made while the original was unsold shows a muted second line under the split: **"4 held by LAX"**, or **"4 held at the time"** once the original has sold (`stock.collectorKnown`).
  - The wording comes from `batchHeldText` and `batchSplitInFull` in `edition-run.vm.ts`, with unit tests.
- **Column widths.** "Added" and "Prints" have fixed widths (104 px and 72 px), so stock refs and state get more room.

### Finding 5: repeated copy, mixed names. Fixed.

- **Add prints dialog.** It now says "held by LAX until the original sells" once, in the split text.
  - The buyer hint shows only for a run with no linked original, and only when the batch has a buyer part.
  - The footer no longer repeats the hold. It reads "LAX prints go on sale now, those held for the buyer of the original included; the artist's go on sale when they offer them." After the sale it reads "…; the artist and the buyer of the original offer theirs."
  - New helper: `stockBatchBuyerPart`.
- **Run form.** `openBuyerHint` takes the buyer part and returns nothing for 0, so a legacy 0 / 50 / 50 run shows no "Held by LAX" hint. There is a component test for this.
- **Names.** "Buyer of the original" is used throughout:
  - the stock table and its section summary (`openRatioText`: "10 buyer of the original, 10 artist, 4 LAX in every 24 new prints");
  - the success toast ("4 held for the buyer of the original");
  - the "Transferred" tile hint ("To the buyer of the original when it sold");
  - the run-form notice ("This run was set up with no share for the buyer of the original. Set their number to give them prints from the next batch.").
  "Collector" stays only in the "Held for the collector" tile label.

### Migration number

#1606 merged into `main` with `0409_bid_home_setting`, journal idx 401, `when` 1813579200000. I merged `origin/main` (`4e5c75f4`) and moved this PR's migration to 0410:
- `0410_open_edition_collector_share.sql`, with its rollback in `0410_rollback.sql`. The rollback deletes ledger row `1813665600000`.
- Journal entry idx 402, `when` 1813665600000, one day after main's newest entry.
- `0409_rollback.sql` is main's.
- The 0410 tests and comments are renumbered, and the journal test now expects 0410 to follow 0409.

`db:verify-migration-pair` passes for both `0410_open_edition_collector_share` and `0409_bid_home_setting`. On a fresh database, `db:migrate` applies both ledger rows, `bid_home_setting` exists, and the new `shop_edition` columns exist.

### Checks

| Check | Result |
|---|---|
| `turbo build` shop-admin (`next build`), shop-api, worker, on the merged head | pass (37/37) |
| `tsc --noEmit`: shop-domain, db, shop-api, shop-admin, worker (merged head) | pass |
| `biome check` shop-api, shop-admin, worker, shop-domain, db | pass |
| `lint:layers`, `lint:deps`, `lint:admin-capability-drift`, `lint:ui-guardrails`, `lint:client-boundary` | pass |
| shop-domain `vitest --maxWorkers=2` | 1397 pass |
| shop-admin `vitest --maxWorkers=2` | 183 files, 2007 tests pass (merged head) |
| shop-api `vitest --maxWorkers=2`, full, DB integration (`19a8e185`) | 348 files, 3782 tests pass. After the merge, the edition-run, phase and scheduler suites were re-run on a fresh database: 10 files, 65 tests pass. |
| worker `vitest --maxWorkers=2` (`19a8e185`) | 3010 pass, 10 skipped. Only `crm-deal-naming-reader.integration.test.ts` fails (`shop_order_line_target_xor`), as on `main` in every round. After the merge, `zoho/fulfilment` passes: 11 files, 119 tests. |
| db `vitest --maxWorkers=2`, whole package on the shared database (`19a8e185`) | 1517 pass, 11 fail in the same 7 files as the last rounds (0246, 0257, 0261, 0386, 0404, 0407 rollbacks and the collection-reminder backfill). This is caused by rows other suites leave behind. On a fresh migrated database those files plus 0409, journal and roles pass: 15 files, 215 tests. |
| db after renumber (fresh database `fresh2`): `migration-0410*`, `migration-0409*`, `migration-journal`, `migrate-roles` | 5 files, 97 tests pass |
| Role contracts after `db:roles` (one file at a time) | api_app 31, shop_app 18, worker_app 49 pass. Running two contract files in parallel on one database fails a few cases, because they share grants. |
| Role probes (`db:roles`, logged in as each role) | `worker_app` can read `shop_artwork.open_ratio_buyer/artist/lax`, `open_default_artist_pct` and `shop_edition.held_for_buyer`, `listing_status`. It cannot read `collector_hold_ended_at`. `shop_app` can read the new columns. `api_app` cannot read `shop_edition`. |
| Playwright on a temporary preview page (`next dev`, not committed): stock card held, after the sale, legacy 0 / 50 / 50; Add prints for each; run form (legacy, and 10 / 10 / 4 linked). 1280 px (in a 768 px column, as in the editor) and 375 px, light and dark (28 screenshots, not committed). | No horizontal page or dialog overflow and no page errors. The header overlap is gone. "Held for the collector" shows before the sale and "Transferred" after. "4 held at the time" shows after the sale. In Add prints the hold is said once, and the legacy ratio shows no hint. Stock refs are still cut with an ellipsis at the 736 px card width, with the full value in the tooltip, as before this change. |

### Still open for the owner

- The two points from "Changes for revised design": period-0 history, and turning on `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS`.
- Finding 2 now follows the owner rule literally: an unpaid reservation is not sold. If the owner would rather keep such prints with LAX, the change is in one place, `HELD_PRINT_COMMITTED_STATES`.

## Final recheck 2

Verdict: SHIP

Rechecked PR head `1550376f`, merged locally with `origin/main` `1e1aec87` for the test runs. It also merges cleanly onto the newer `origin/main` `58fb1d22` (#1611 adds no migration). I did not change the PR branch.

### Blocking finding 1 (sale assignment racing Add prints): fixed

- `assignOriginalSaleInTransaction` now locks the original and all its runs (`shop_artwork`, `ORDER BY id FOR UPDATE`) before it reads any held print. It then reads the runs again with `FOR UPDATE` in a new statement, so a run created while it waited is included.
- Lock order is the same everywhere: `shop_artwork` rows first, then `shop_edition` rows. Add prints locks the run first, and Create prints locks the original first. `settleCollectorHoldsForPrints` locks only edition rows and reads the sale without a lock, so it never waits on an artwork lock while holding an edition lock. No new lock cycle.
- The integration test "transfers a batch added while the original's sale is being assigned" really runs both transactions. The batch transaction stops after `findCollector` has returned null, the sale is started and is still blocked 500 ms later, and then the batch is released. It passes on the PR head. I put back the writer from `08779b12` and the test failed (`expected true to be false` on `saleDone`), so the test proves the fix.

### Finding 2 (held print in an unpaid checkout): fixed as specified

- `planCollectorTransfer` returns `transfer`, `keptByLax` (`sold` only) and `awaitingOrder` (`reserved` / `held`). When the original sells, a print in `awaitingOrder` keeps `held_for_buyer`.
- `settleCollectorHoldsForPrints` runs in the same transaction as each of these:
  - reservation release (`releaseReservedEditionsForOrder`);
  - payment (`applyShopPayment`);
  - stock-hold release;
  - stock-hold expiry.
  
  When it runs:
  - A released print goes to the collector, and a paid print stays LAX's with its hold ended.
  - Each run gets one audit row with `transferred`, `keptByLax` and `awaitingOrder` stock refs, plus `shop.editions.allocated`.
  - Running it again does nothing.
- Order of events, worked through:
  - Release first: the sale's `FOR UPDATE` waits on the print row, then sees the print released and transfers it.
  - Sale first: the release waits on the print, then sees the sale assigned and transfers it.
- The Postgres test covers sold → kept, reserved → still held, cancel → transferred, pay → kept, 3 audit rows, and an idempotent re-settle. It passes.

### UI (findings 4, 5): fixed

I built a temporary preview page in shop-admin (`next dev`, removed afterwards, not committed). It showed:
- the stock card: held, after the sale, and legacy 0 / 50 / 50;
- Add prints: held, sold, legacy, and unlinked;
- the run form at 10 / 10 / 4.

I took 32 screenshots: 1280 px (in a 768 px column) and 375 px, in light and dark, using the theme cookie. There was no page or dialog overflow and no page errors.
- The "Split" header no longer collides with anything. "10 held by LAX" changes to "10 held at the time" after the sale. The "Transferred" tile reads "To the buyer of the original when it sold".
- In Add prints, the hold is stated once. The legacy ratio shows no hint and no buyer part. "Buyer of the original" is used throughout, and "collector" appears only in "Held for the collector".
- At 375 px the batch table becomes cards and the ratio rows stack. Both are readable in dark mode.

### Migration

- `origin/main`'s newest migration is `0409_bid_home_setting` (journal idx 401, `when` 1813579200000). This PR's migration is now `0410_open_edition_collector_share`, journal idx 402, `when` 1813665600000, and it is the last entry.
- `0410_rollback.sql` deletes ledger row `1813665600000`, its own row. `0409_rollback.sql` is main's, unchanged.
- `db:verify-migration-pair` passes for both `0410_open_edition_collector_share` and `0409_bid_home_setting`.
- `git merge-tree` against current `origin/main` reports no conflicts.

### Checks (merged head; local Postgres 16, a separate fresh database per suite, each set up with `db:migrate` + `db:roles`)

| Check | Result |
| --- | --- |
| `turbo build` for db, shop-api, worker, shop-admin and their dependencies | pass (37/37) |
| `tsc --noEmit`: shop-domain, db, shop-api, shop-admin, worker | pass |
| `biome check` on the 83 changed TS / JSON files | pass |
| `lint:layers`, `lint:deps`, `lint:admin-capability-drift`, `lint:ui-guardrails`, `lint:client-boundary` | pass |
| shop-domain `vitest --maxWorkers=2` | 49 files, 1397 pass |
| shop-admin `vitest --maxWorkers=2` | 183 files, 2007 pass |
| db `vitest --maxWorkers=2`, whole package, fresh database | 254 files, 1538 pass, 0 fail |
| shop-api `vitest --maxWorkers=2`, full, DB integration | 3767 pass, 25 skipped. 2 files failed in `beforeAll` with `tuple concurrently updated` in `ensureRole`: the cluster-wide role setup collided with the worker and db suites running at the same time on other databases. Re-run alone: 2 files, 25 tests pass. `edition-runs/`: 5 files, 29 tests pass. |
| worker `vitest --maxWorkers=2` | 3010 pass, 10 skipped. Only `crm-deal-naming-reader.integration.test.ts` fails (`shop_order_line_target_xor`), as on `main` in every round. |
| Role probes after `db:roles`, logged in as each role | `worker_app` can read `shop_artwork.open_ratio_buyer/artist/lax` and `open_default_artist_pct`, and `shop_edition.held_for_buyer` and `listing_status`. It cannot read `collector_hold_ended_at`. `shop_app` can read all the new columns. `api_app` cannot read `shop_artwork` or `shop_edition`. |
| CI on `1550376f` | 40 checks pass, 1 skipped (`art-browser-gates`, out of scope), `ci-result` success |

### Non-blocking notes

- `db:verify-migration-pair` commits the rollback on the database it is pointed at, because `0410_rollback.sql` has its own `BEGIN` / `COMMIT`. On a migrated database this drops the column grants until `db:roles` runs again. I hit exactly this before re-running `db:roles`. The script is not new and CI runs it on a throwaway database, but nobody should point it at a shared database.
- A checkout holding two or more held prints of the same run, paid or released at the exact moment the original's sale is assigned, can lock those prints in a different order from the sale's `ORDER BY artwork_id, stock_ref`. Postgres detects the deadlock and aborts one of the two transactions, so nothing is lost: the webhook retries, and staff retry the sale. Rare, and the same as existing multi-row edition updates.
- Add prints on a run with no linked original still says "(held by LAX until the original sells)" in the split text, next to "No linked original: LAX holds these prints". This is copy only.
- Stock-hold release and expiry still have no end-to-end test of their own. They share the tested `settleCollectorHoldsForPrints`.
- Still open for the owner, unchanged: period-0 history, turning on `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS`, and `Total_Edition_Quantity` for open groups (#1574 §4.2).
