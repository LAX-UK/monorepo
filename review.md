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
