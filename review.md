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

## Fixes after review

Fixed on `feat/zoho-catalogue-master-3b` in `78f65017`, on top of a merge of `origin/main` (no rebase). Migration 0413 is unchanged and still the next free number after `origin/main`'s newest (0412). No new tables or grants were needed: the allow-list change detection reads the existing `zoho_catalogue_sync_run.detail`.

### Blocking

1. **Live mode while the group mirror writes the same fields.**
   - Worker: `apps/worker/src/env.ts` refuses `ZOHO_PRINT_CATALOGUE_MODE=live` unless `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`. The default (`follow`) is refused too.
   - Shop: `POST /internal/inventory/zoho-print-catalogue` answers `409 print_catalogue_master_is_lax` to a non-dry-run `zoho_master` apply while `PRINT_CATALOGUE_MASTER=lax`. Dry runs and `reverted_from_zoho_master` (the copy-back) are still taken. The new code is in `MOVE_REFUSAL_CODES`, so the worker gets an `InventoryPeerRefusedError`. That throw becomes `apply_failed`: nothing is held or written, the watermark stays, and the record applies on the next pass once shop-api is on `zoho`.
   - Tests:
     - `R1` (`zoho-catalogue-env.test.ts`): live with the mirror at `follow`, and with the mirror at its default, both refused.
     - Route test: 409 under `lax`, with dry run and copy-back still allowed.
     - `catalogue-flip.test.ts`: the 409 through the real peer client rejects the apply, with no hold and no Zoho write.
2. **The freeze missed the create paths.**
   - `assertPrintFieldsEditable` now guards `POST /admin/v1/artworks` with `run` or `prints`, `POST /artworks/import` when `eligibleForEditionAllocation` is true, and `POST /artworks/:id/proof-listings`.
   - The import guards on eligibility because eligibility cannot change after creation (`assertArtworkImportIdentityUnchanged`), so an original's import never reaches a prints listing and stays open.
   - Tests:
     - `R4`: `POST /artworks` with a run under `zoho` gets 409 `shop.managed_in_zoho`, and `createArtwork` is not called.
     - Original-with-prints and import refused; a plain original still created; all of them open under `lax`.
     - Proof listing refused (`edition-runs.routes.test.ts`).
3. **An older Zoho version applied over a newer one.**
   - Inside the record lock, `processRun` and `processOriginal` first read the live ledger's assessed version (`newerVersionApplied`).
   - When that version is newer than `run.modifiedAt`, the record is settled as `stale` / `newer_version_applied` and not applied. The ledger keeps the newer version (`GREATEST`).
   - Test: `R5` (`catalogue-live.integration.test.ts`). A nightly reads v1, a notice applies v2, and the nightly reports `stale`. LAX keeps "New name", Zoho stays `Applied`, and the next pass is `unchanged`.
4. **Copy-back skipped only stored holds.**
   - `CatalogueCopyBackService` now runs the pure `assessPrintRun` per run, with the run's register rows, listing, sales and siblings, and reports any hold as `held_not_copied` (`assessed: true`).
   - Siblings come from the same `printRuns()` read, so there are no extra Zoho calls.
   - The LAX context read is now one shared function (`print-run-lax-context.ts`), used by the sync and the copy-back.
   - Test: `R2`. With no stored hold, £10 against a £400 floor gives `held_not_copied`, nothing is sent to LAX Shop, and the price is unchanged.

### Non-blocking

5. **Off-list edits waited for the nightly.**
   - Every live full pass records the allow-list it ran under (`detail.allowlist`).
   - When the list in force differs from the last finished full live pass's (changed, cleared, or live just switched on), the next 15-minute check runs a full pass (`full:live:<time>`). New store method: `lastFinishedFullPassDetail`.
   - Test: `R3`. During the canary the check is incremental and the off-list edit waits. After the list is cleared, the next check is `full:live:` and applies the edit. The check after that is incremental again.
6. **"Waiting for LAX" on off-list runs.**
   - The runbook is corrected (docs and PR body). Off-list records get no Zoho write; operators watch their `dry_run` outcomes in Last check. `Waiting for LAX` is only expected on the test Product until its code lands.
   - The code was left as it is: writing to Zoho for records that are not live would break the canary's "nothing written".
7. **Re-check dedup.**
   - Replaced the fixed `jobId` with BullMQ `deduplication: { id }`, with `removeOnComplete: true` and `removeOnFail: true`. A failed re-check is not kept and no longer blocks later requests.
   - A request made while a job is running is still covered by the 15-minute safety net (documented).
   - Test: `catalogue-flip.test.ts` asserts the options.
8. **Blank `Base_Price`.**
   - New hold `base_price_missing` (contracts and the shop-admin label). It applies when Zoho's price is blank and the LAX listing has a price or the run has a first sale. A blank price on unpriced, unsold prints is not held.
   - Test: `assess-print-run.test.ts`.
9. **New artist codes and the stored registry.**
   - `createStoredOrDerivedCodeRegistryReader` now reads stored and derived together: the stored registry plus `planRegistryBackfill(rows, stored).add`. These are the backfill's own rules, so nothing that clashes with a stored entry is added.
   - Test: `drizzle-derived-code-registry.reader.test.ts` (merge, clash refused, new artist still known once something is stored).
10. **Stock-code write-back lock.**
    - `sendStockCode` now runs its read, compare and write under `zoho_listing:{registerId}` (`DrizzleZohoListingLock`, the same key as the other Products writers).
    - It reads Zoho again just before the write. If the code or `Modified_Time` moved, it retries (409, retryable), and that retry raises a conflict instead of writing.
    - The live `applyOriginal` `LAX_Sync_*` write to Products also takes that key now.
    - Tests: `zoho-artwork-writeback-service.test.ts` checks the read happens inside the lock, and that a code typed between the two reads is not overwritten and the delivery is retried.
11. **Credits.** Not changed in code. Runbook step 9 now says to measure a full live pass's credits against the floor in the sandbox.
12. **Gaps before step 10.** Runbook step 10 now states that deletion-with-sales withdrawal (design 3.1) and `framesInUse` must land first. They are still open (3c and later).
13. **Nits.** Not addressed: the three route settings checked in three places, `hashtext` collisions, the size of `catalogue-sync-service.ts`, and `recheck_lax` labelling.

### Commands run (local Postgres 16 and Redis, fresh database: `db:migrate`, `seed-worker-role-contract-probes`, `db:roles`)

- `pnpm turbo run typecheck` for every dependent of persistence and artwork-register-contracts: 60 of 60.
- `pnpm turbo run build lint --filter=@auction/worker... --filter=@auction/shop-api... --filter=@auction/shop-admin`: 71 of 71.
- `npx biome check .`: clean (3 warnings in the unrelated `staff-ui` test). `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` and `lint:admin-capability-drift` passed.
- Tests, all with `vitest run --maxWorkers=2`:
  - worker, full suite: 3,227 passed. One file failed, `crm-deal-naming-reader.integration.test.ts`, the same seed failure as on `main`.
  - `catalogue-live.integration.test.ts` as `worker_app`: 13 passed. With the three fixes temporarily disabled, R2, R3 and R5 fail.
  - artwork-register-contracts: 702 passed.
  - persistence `zoho-catalogue`: 9 passed.
  - db `migration-0413`, `migration-0412`, `migrate-roles` and `worker-app-role`: 143 passed.
  - shop-admin `zoho-catalogue`: 6 passed.
  - shop-api affected suites: 338 passed.
  - shop-api, full suite with Postgres: 3,820 passed.

## Final recheck (head 78f65017)

Verdict: SHIP

Rechecked head `78f65017` (merge of `origin/main` `a445557a`, then the fixes). It merges cleanly into the current `origin/main` `e3130660`. Every blocking and non-blocking finding is fixed, or is justified and documented. I found nothing the fixes broke. Two follow-ups for before step 10 are listed at the end. Neither blocks the merge.

### R1 to R5 on the current head, each confirmed by removing its fix

Each test passes on the head. With its fix removed in a local copy (never pushed), each one fails, so it passes because of the fix.

- **R1.** `zoho-catalogue-env.test.ts` checks that live is refused with the mirror at `follow`, and refused with the mirror at its default.
  - With the `env.ts` check removed, both cases fail.
  - On the shop side, the route test "refuses a live zoho_master apply with 409" fails once the `PRINT_CATALOGUE_MASTER=lax` check is removed.
  - `catalogue-flip.test.ts` turns the 409 into `apply_failed`, with no hold and no Zoho write.
- **R2.** Copy-back of £10 against a £400 floor, with no stored hold, gives `held_not_copied`. With the `assessPrintRun` hold check removed, the test fails.
- **R3.** The first check after the list is cleared is `full:live:` and applies the edit made off the list. With `allowlistChangedSinceFullPass` forced to false, the test fails.
- **R4.** `POST /artworks` with a run under `zoho` gets 409, and an original saved with prints also gets 409. With the guard removed, both fail.
- **R5.** The nightly reports `stale` (`newer_version_applied`) and LAX keeps "New name". With `newerVersionApplied` short-circuited, the test fails.

### The 10 findings

1. **Dual writer.**
   - The worker env refuses `live` unless `ZOHO_PRINT_GROUP_MIRROR_MODE=dry_run`. The mirror's enum is only `follow | dry_run`, so this leaves no gap.
   - The shop route refuses only `zoho_master` with `dryRun !== true` while `lax`. The copy-back (`reverted_from_zoho_master`) and dry runs still pass, which is right for revert step 2, where the master is still `zoho`.
2. **Freeze.**
   - These Shop Admin write paths are guarded:
     - `PUT /artworks/:id`, for a prints listing's title, price and source original.
     - `PUT /artworks/:id/price`.
     - `POST /artworks` with a run or prints.
     - `POST /artworks/import` when it is eligible for edition allocation.
     - `PUT /artworks/:id/run`.
     - Proof, companion and prints listings.
   - These paths are left open, correctly. Edition facts stay LAX's in v1 (design 9.5), and the ownership table gives stock batches, visibility and sale authority to LAX.
   - `print_size`, `print_paper` and `frames_offered` cannot be written through any admin route.
   - `container.ts` wires `PRINT_CATALOGUE_MASTER` into both the admin and the inventory deps.
3. **Stale version.**
   - `newerVersionApplied` runs inside the record lock in both `processRun` and `processOriginal`, before the assessment.
   - The ledger stores Zoho's own `Modified_Time` (`zohoModifiedAt: run.modifiedAt`), never a local clock, so a later real edit cannot be wrongly called stale. Only a strictly newer applied version blocks.
   - A stale outcome writes nothing and reconciles no holds. `markSeen` keeps the newer version (`GREATEST`).
4. **Copy-back assessment.**
   - It reads through the same `readPrintRunLaxContext` as the sync, with siblings taken from the same `printRuns()` read.
   - `allowlisted: false` only changes `detail`, not the outcome.
   - Stored holds are still checked first.
5. **Allow-list change.**
   - Every live pass records `detail.allowlist`.
   - `lastFinishedFullPassDetail` reads only finished `nightly` runs in `live` mode. Turning live on, changing the list and clearing it all start a full pass. A restart with the same list does not.
6. **Runbook.** "Waiting for LAX" is now expected only on the test Product, in the docs and the PR body. Keeping off-list records write-free is justified.
7. **Re-check dedup.**
   - BullMQ 5.77.6 (lockfile) supports `deduplication: { id }`, and nothing is kept on complete or fail.
   - The dedup id sorts `waitsFor`, so the same request in a different order is one job.
8. **`base_price_missing`.** Held when `Base_Price` is blank and the LAX listing has a price or a first sale. Blank on unpriced, unsold prints passes. Covered by the contracts and assessment tests.
9. **Registry.** Stored and derived are read together through `planRegistryBackfill(rows, stored).add`, so a clash with a stored entry is never added. Before anything is stored, the same derivation as the dry run is used, so a deploy is unchanged.
10. **Stock-code lock.**
    - `sendStockCode` runs under `DrizzleZohoListingLock.withLock([registerId])`, the `zoho_listing:` key.
    - It reads Zoho again just before the write and compares the code and `Modified_Time`. A change throws a retryable 409, and the retry raises a conflict instead of writing.
    - The live `applyOriginal` `LAX_Sync_*` write takes the same key whenever a register row exists. With no row, no other Products writer is keyed to that record.
    - There is no deadlock: the catalogue record lock is a try-lock, and the write-back consumer never takes it.
- **11 to 13** (credits, the two gaps before step 10, and the nits) are documented in the runbook and tracked for 3c and later, as stated in "Fixes after review".

### Everything still defaults off

- `ZOHO_PRINT_CATALOGUE_MODE` defaults to `off`, `PRINT_CATALOGUE_MASTER` (shop-api) defaults to `lax`, and `ZOHO_PRINT_GROUP_MIRROR_MODE` defaults to `follow`.
- The allow-list full-pass trigger runs only in `live` mode.
- The new route refusal applies only to live applies, and nothing sends one while the sync is off.
- A deploy changes nothing.

### Migration and grants

- **Numbering:** `0413_zoho_catalogue_flip` is still the next free number. The newest migration on current `origin/main` (`e3130660`) is 0412.
- **Journal:** the 0413 `when` is `1813924800000`, after 0412's `1813838400000`. The rollback's `DELETE … created_at = 1813924800000` matches it.
- **Fresh local Postgres 16:**
  - `db:migrate`, `seed-worker-role-contract-probes` and `db:roles` all ran.
  - `0413_rollback.sql` ran twice: the first run applied, and the second skipped cleanly. `db:migrate` and `db:roles` then re-applied.
- **Probes after re-applying:**
  - `worker_app`: SELECT on holds; DELETE on holds refused; UPDATE on the registry refused; column read of `frames_offered`; UPDATE on `shop_artwork` refused.
  - `shop_app`: SELECT on holds; INSERT on the registry refused.
  - `api_app`: SELECT refused on holds and on the registry.

### Commands run (head `78f65017`, local Postgres 16 and Redis)

- `pnpm turbo run build --filter=@auction/worker... --filter=@auction/shop-api... --filter=@auction/shop-admin` passed (37 of 37).
- `pnpm turbo run typecheck --filter=...@auction/persistence --filter=...@auction/artwork-register-contracts` passed (60 of 60).
- `pnpm turbo run lint` for the same filters passed (68 of 68).
- `npx biome check .` was clean, with 3 warnings in the unrelated `staff-ui` test.
- `lint:deps`, `lint:layers`, `lint:datetime`, `lint:test-mocks` and `lint:admin-capability-drift` all passed.
- Tests, all with `vitest run --maxWorkers=2`:
  - worker, full suite as `worker_app`: 3,227 passed, 3 skipped. One file failed, `crm-deal-naming-reader.integration.test.ts`, the seed failure already known on `main`.
  - worker `zoho/catalogue` and `zoho/artwork`: 538 passed (53 files).
  - shop-api affected suites: 155 passed:
    - the artwork catalogue and edition-runs route tests
    - the internal print-catalogue and art-listing route tests
    - `zoho-print-catalogue.integration.test.ts` as `shop_app`: 7 passed, not skipped
  - artwork-register-contracts: 702 passed.
  - persistence `zoho-catalogue`: 9 passed.
  - shop-admin `zoho-catalogue`: 6 passed.
  - db `migration-0413`, `migration-0412`, `migrate-roles` and `worker-app-role`: 143 passed.
- CI on `78f65017`: green. All 41 check runs passed, apart from `art-browser-gates`, which was skipped by its paths filter. `ci-result`, `test`, `worker-role-contract`, `build`, `browser-gates`, `account-browser-gates`, shop-api vitest 1 to 4 and the docker images all passed.

### Follow-ups (not blocking; before step 10)

1. **A full pass that fails or stops leaves every 15-minute check as a full pass.**
   - When the allow-list changes, `allowlistChangedSinceFullPass` stays true until a full live pass finishes.
   - If that pass fails, for example from a transient Zoho error, or stops at the credit floor, every 15-minute check becomes a full pass, not an incremental one.
   - Spend stays bounded by the credit floor, and notices still apply, but a failure that keeps happening spends credits down to the floor through the day instead of once a night.
   - Consider: an alert or backoff after two failed triggered full passes, or falling back to an incremental pass after one.
2. **Misordered flags make records `apply_failed` and hold the watermark.**
   - The case is the worker on `live` while shop-api is still on `lax`.
   - It is safe: nothing is written, and the record applies once shop-api is on `zoho`.
   - The watermark stays pinned, so each check re-reads from it. The operator should treat `apply_failed` with `print_catalogue_master_is_lax` as "finish step 3". Worth one line in the runbook.
