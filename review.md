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
