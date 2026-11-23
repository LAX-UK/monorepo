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
