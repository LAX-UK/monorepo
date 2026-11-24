Verdict: FIX FIRST

# Review of #1688, "Zoho catalogue master: the flip (PR 3b)"

Reviewed head `24ef6ee8` against `main` `ae0a039d`, using the approved design (`docs/design/zoho-catalogue-master.md`, sections 1, 3.1 to 3.3, 4, 8 row 3 and 10) and the 3b scope in #1646's "Next PRs".

The core is well built:

- The pure assessment drives every path.
- 3a's ledger plan, `laxOwnedPairs`, lock and journal are reused, not copied.
- Writes compare before they write.
- Holds are stored instead of overwriting.
- Defaults leave a deploy inert.

Four gaps break the owner's rules ("one owner per field", "no conflicts between systems", "always in sync"). Each one fails a test I wrote. The gaps sit on paths the canary and the revert will use, so they should be fixed before merge, not left for 3c.

## Blocking

1. **Live mode can run while the print group mirror still writes the same Zoho fields.**
   - `apps/worker/src/env.ts` accepts `ZOHO_PRINT_CATALOGUE_MODE=live` even when `ZOHO_PRINT_GROUP_MIRROR_MODE` is `follow`, which is its default.
   - In `follow`, the group mirror writes the Zoho-owned plan fields from LAX: `Total_Edition_Quantity`, `Collector_Allocation` and the others (`plan-print-group.ts`, `zoho-print-modules.ts`). The inbound sync applies the same fields from Zoho, so a sale can write LAX's old plan over a staff edit that has not been applied yet.
   - The shop side has the same gap. `POST /internal/inventory/zoho-print-catalogue` applies `zoho_master` changes even while shop-api runs with `PRINT_CATALOGUE_MASTER=lax`. Shop Admin and Zoho then both own the fields.
   - The runbook sets these flags in order, but nothing enforces the order.
   - Fix:
     - Make the worker env refuse `live` unless the group mirror is `dry_run`.
     - Have the route refuse non-dry-run `zoho_master` applies while `PRINT_CATALOGUE_MASTER=lax`. Copy-back's `reverted_from_zoho_master` stays allowed. The worker turns the refusal into a hold or an `apply_failed`.
   - Test: `R1` fails. With live mode set and the mirror at `follow`, the env loads.

2. **The freeze misses the create path.**
   - `POST /admin/v1/artworks` (`artworks.routes.ts:173`) takes `run` and `prints` and creates a prints listing with every Zoho-owned run field. It never calls `assertPrintFieldsEditable`.
   - With `PRINT_CATALOGUE_MASTER=zoho`, staff can still create a run in LAX that Zoho has no record of, so the systems split at once.
   - Two more write paths need checking in the same pass. Neither has a guard:
     - `POST /artworks/import`, which carries `printPricePence` and `eligibleForEditionAllocation`.
     - `POST /artworks/:id/proof-listings`, which carries a print price and the proofs.
   - Test: `R4` fails. Under `zoho` the route test gets 200 and `createArtwork` is called, where 409 `shop.managed_in_zoho` was expected.

3. **A pass can apply an older Zoho version over a newer one, and nothing repairs it until the next nightly.**
   - `processRun` re-assesses under the record lock but uses the `run` from the page it read earlier. It does not read the record again, and it does not compare `run.modifiedAt` with the version the ledger already has as assessed.
   - The nightly does not filter by version at all (`assessedVersions` is skipped for `nightly`). An incremental filters each page once, before working through it.
   - So this happens:
     1. A pass reads a page.
     2. Staff save a record further down that page, and its notice applies v2.
     3. The pass reaches the record and applies v1 to LAX Shop. `LAX_Sync_State` stays `Applied`.
     4. `markSeen` keeps v2 as assessed (`GREATEST`), so every 15-minute check skips the record.
   - LAX stays on the old values while Zoho shows the new ones as applied, for up to a day. During the nightly, with 200-record pages and several Zoho calls per record, this is likely.
   - The "Zoho edit during a pass" integration test does not catch it, because no notice applies v2 in between.
   - Fix: inside the lock, either read the record from Zoho again, or skip it (settled, `stale`) when the ledger's assessed version is newer than `run.modifiedAt`. Apply the same guard in `processOriginal`.
   - Test: `R5` fails. The nightly applies "Old name" after the notice applied "New name".

4. **The revert's copy-back skips only stored holds, so it writes values the live sync would have held.**
   - `CatalogueCopyBackService.copyRun` checks `holds.openFor()` and otherwise sends Zoho's values to LAX Shop. LAX Shop does not check the price floor (`writeColumns`).
   - Some records were never assessed live, so they have no stored hold:
     - records off the canary allow-list, the most likely state when a revert is needed;
     - records edited after step 1 of the revert turned the sync off.
   - For those, a `Base_Price` below `LAX_Price_Floor` is copied into LAX, and so are other values the assessment would hold.
   - This breaks "holds instead of overwrites" on the revert path.
   - Fix: run the same pure `assessPrintRun` per run, with the run's listing, sales, siblings and original, and report any hold as `held_not_copied`.
   - Test: `R2` fails. A run priced at £10 against a £400 floor is copied.

## Non-blocking

5. **Edits made off the allow-list wait for the nightly after the list is cleared, not the next 15-minute check.**
   - Off-list results are `dry_run` and count as settled, so the live watermark moves past them during the canary. After step 10, the incremental reads only from the watermark, minus 5 minutes.
   - The integration test only uses nightly passes, so it does not show this.
   - Fix: either have the runbook trigger a nightly (full) pass right after step 10, or start one when the allow-list changes.
   - Test: `R3` fails as written.
6. **The runbook tells operators to watch "`Waiting for LAX` on runs off the list" (PR body, step 9), but nothing writes it.** Off-list records get no Zoho write. Change the runbook or the code.
7. **The re-check job's deduplication can drop requests.**
   - `createQueueRecheckHook` uses a fixed `jobId` with `removeOnFail: 100`. Under BullMQ's jobId rules, a retained failed job, or one still active, makes later `add` calls with that id no-ops.
   - One failure of `recheck-basket_closed+reservation_done-all` therefore turns off the order-event hook until 100 newer failures push it out. Only the 15-minute safety net is left.
   - This is from reading the code; I did not run it, because there is no Redis here.
   - Fix: use `removeOnFail: true`, or BullMQ's `deduplication` option.
8. **A blank `Base_Price` in Zoho clears LAX Shop's price.** `printPricePence: null` is applied to a listing that may be on sale, and it is not held. Consider a hold such as `base_price_missing` when prints have been offered.
9. **New artist codes stop reaching the registry once anything is stored.**
   - Once the backfill has stored anything, `createStoredOrDerivedCodeRegistryReader` drops the derived registry entirely.
   - During the canary, the artwork sync still takes off-list Products in from typed codes. A new artist code that arrives that way never reaches the stored registry, so that artist's later originals are held (`unknown_code`) after step 10.
   - Fix: re-run `zoho:code-registry-backfill --apply` at step 10 (put it in the runbook), or read stored and derived together.
10. **The stock-code write-back is not "locked" as the 3a scope said.**
    - `sendStockCode` reads, compares and then updates `Reference_Stock_Code` without the shared `zoho_listing:{registerId}` advisory lock that the other Products writers take.
    - It also writes without a Zoho-side compare. A code typed in that short window would be overwritten, so the gap is small but real.
    - The live `applyOriginal` also writes `LAX_Sync_*` to Products under a different lock key.
11. **Zoho credits.**
    - Every live record costs an extra `liveRun` GET and a `ledgerByKey` COQL query, even when nothing changes.
    - Every 15-minute pass also re-fetches every record that has a hold waiting for LAX state.
    - At catalogue scale the nightly roughly triples its credit use. Measure this in the sandbox (step 8 or 9) against the credit floor.
12. **Two documented gaps must land before step 10:**
    - A run deleted in Zoho with sales is not withdrawn from sale (design 3.1).
    - `framesInUse` is always empty, so no frame-in-use hold exists yet.
    - Track both explicitly, because "live for all" goes against design 3.1 until they land.
13. Nits:
    - The three inventory route settings are checked in three places (`env.ts`, `createLive`, `createCatalogueCopyBackService`).
    - Advisory keys go through 32-bit `hashtext`, so two records can collide. A collision only delays a record to the next pass, but it is worth noting.
    - `catalogue-sync-service.ts` is now about 1,000 lines. The live record processing (`processRun`, `processOriginal`, `busy`, `failed`, `recheckWaiting`) could be its own collaborator.
    - Holds closed in `recheckWaiting` are marked `recheck_lax` even when a Zoho edit fixed them.

## Verified

- **Defaults:** `ZOHO_PRINT_CATALOGUE_MODE=off` and `PRINT_CATALOGUE_MASTER=lax`. With these, no live wiring, re-check queue or intake change is built, and the new tables start empty. Deploying changes nothing, apart from the three dry-run notes in the PR.
- **One owner per field on the live path:**
  - `liveRunWriteBack` writes only LAX-owned pairs from 3a's `laxOwnedPairs`, plus `LAX_Sync_*`. `Print_Group_ID` and `LAX_Run_Ref` are never written over a Zoho value.
  - LAX Shop's apply writes only the Zoho-owned columns, through `changeRun`. A refusal becomes a `lax_shop_refused` hold.
- **Accept Zoho's:** `resolveConflict` refuses with `code_issued_by_lax`, and `canAcceptZoho` is false, for codes marked `issuedByLax` by `issue()` or `issuePrintGroup()`. In production `create()` is called only with the `zoho` actor, so no code LAX issued is left unmarked.
- **Holds:**
  - Each record and hold key has one open row (partial unique index).
  - Closed holds are kept as history.
  - Clearing from the LAX side works (integration test).
  - Re-check paging uses a key cursor, so it cannot loop.
- **Registry backfill:** reports unreadable codes, non-conforming artist and collection codes, and clashes. It never adds them, and it is append-only and idempotent.
- **Concurrency:** records with the same id are serialised by the per-record advisory lock. One dedicated connection is held and released, and the catalogue queue runs one job at a time. The concurrent-passes integration test passes.
- **Crash mid-apply:** every step is keyed (register by Zoho id, listing by reader, ledger by `LAX_Mirror_Key`, write-back compares first), so `apply_failed` pins the watermark and the next pass finishes the record without a second intake. The live path keeps no journal and does not need one.
- **Revert gating:** copy-back needs the sync off and the mirror in shadow. The 3a `--apply` is refused until a finished copy-back is newer than the last live activity.
- **Migration 0413:**
  - Numbering follows 0412 with no clash on `main`.
  - `db:migrate` applies on a fresh database.
  - The rollback runs, is idempotent (run twice) and re-applies cleanly.
- **Grants after `db:roles`, probed as each role:**
  - `worker_app` has INSERT, SELECT and UPDATE on holds, and DELETE is refused.
  - `worker_app` has INSERT and SELECT on the registries, and UPDATE is refused.
  - `worker_app` can read `frames_offered` by column, and UPDATE is refused.
  - `shop_app` can read holds and registries, and INSERT is refused.
  - `api_app` has nothing on the new tables (SELECT refused).

## Commands run

All run on a local Postgres 16.

- `pnpm turbo run build --filter=@auction/worker... --filter=@auction/shop-api...` passed (33 of 33).
- `pnpm turbo run typecheck` for worker, shop-api, persistence, contracts, db, shop-contracts and shop-admin passed (41 of 41).
- These lints passed:
  - `npx biome check .` (3 warnings, all in an unrelated `staff-ui` test)
  - `pnpm lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` and `lint:admin-capability-drift`
  - `pnpm turbo run lint` for the touched packages (36 of 36)
- `db:migrate`, `seed-worker-role-contract-probes`, `db:roles`, the grant probes above, and the 0413 rollback and re-apply cycle all succeeded.
- Tests, all with `vitest run --maxWorkers=2`:
  - worker, full suite: 3,207 passed. One file failed, `crm-deal-naming-reader.integration.test.ts`, the seed failure already known on `main`.
  - `catalogue-live.integration.test.ts` as `worker_app`: 10 passed.
  - `artwork-register-contracts`: 702 passed.
  - shop-api affected suites: 514 passed, including `zoho-print-catalogue.integration.test.ts` as `shop_app`, 7 passed.
  - db `migration-0413`, `migration-0412`, `migrate-roles` and `worker-app-role.contract`: 143 passed.

## Adversarial tests

These were written for this review and not committed to the PR. Each fails on the PR head as described above.

- `R1`: env accepts live mode while the group mirror is `follow`.
- `R2`: copy-back writes a price below the floor.
- `R3`: an off-list edit is not picked up by the incremental after the list is cleared.
- `R4`: `POST /artworks` with a run under `PRINT_CATALOGUE_MASTER=zoho`.
- `R5`: a nightly applies an older page version after a notice applied a newer one.
