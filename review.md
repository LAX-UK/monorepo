Verdict: FIX FIRST

# Review of PR #1694: Zoho catalogue master, Bid items (PR 5)

- **Reviewed:** head `0ac764ec`, base `origin/main` `3b8aa2a9`.
- **Reviewed against:** design `docs/design/zoho-catalogue-master.md` 1.2, 2.4, 5, 8 row 5, 10.3, and the owner's rules: one owner per field, no conflicts, systems always in sync, everything off or dry-run by default.
- **How:** independent and adversarial. Adversarial tests were run against a local Postgres 16 with every migration applied and `db:roles` run as `worker_app`. They are not committed. No Zoho org was contacted.

## Blocking findings

1. **A Restricted_Material change made while another hold is open leaves the old clearance active.**
   - **Where:** `assess-bid-item.ts` (the `blocking.length > 0` early return), `catalogue-live-apply.ts` `applyBidItem` (applies only on `update`), and `drizzle-artwork-register.repository.ts` `applyZohoChange` (the only place the clearance lapses).
   - **What's wrong:** when any blocking hold is open (unknown or changed `Maker_Code`, `Item_Type` change, typed stock code, unknown picklist value), the record is not applied. The register therefore keeps the old `restricted_material` and `restricted_material_cleared`.
   - **Who reads the stale value:** `auctionOfferBlockers`, `bidItemOfferBlockers`, `AuctionDraftLotService.createDraft` and shop-api `move()` all read the register.
   - **Reproduced** (integration test, worker_app):
     - The jewel is cleared for `Ivory`.
     - Zoho saves `Restricted_Material=Tortoiseshell` and `Maker_Code=QQQ9` in one edit.
     - After the pass the register still says `restrictedMaterial: "Ivory", restrictedMaterialCleared: "Ivory"`.
     - `auctionOfferBlockers(entry)` returns `[]`, so "Offer at auction" is allowed. The `restricted_material` hold is open in `zoho_catalogue_hold`, but no offer path reads it.
     - An Administrator can also "clear" the stale value.
     - A second reviewer reproduced the same result with an unknown value (`Coral`).
   - **Why it blocks:** this is CITES material, and it breaks the PR's own acceptance line ("a change of `Restricted_Material` after clearance holds it again").
   - **Fix:** drop the clearance whenever Zoho's raw value differs from the cleared one, even when the record is otherwise held. For example, a narrow repository call that runs on the hold path. Alternatively, refuse "Offer at auction" (and lot publish, see 2) while the record has an open `restricted_material` hold.

2. **The restricted-material check is not applied when a lot is published or re-offered.**
   - **Where:** `offer-lock.ts` `checkOfferable` / `ArtworkOfferLock.offer` now accept `object` but never call `bidItemOfferBlockers`. Only the draft-creation paths check it.
   - **Failure scenario** (reproduced by a reviewer): clear `Ivory`, make the draft lot, Zoho changes the value so the clearance lapses, then staff publish the draft. `offer()` returns `moved`.
   - **Also:** `apps/api/src/services/reoffer/register-artwork-place.guard.ts:34` refuses a re-offer on Zoho Sold or Reserved only for `kind === "original"`. A watch Zoho shows as Sold can be offered to the underbidder.
   - **Fix:** use `isOneOffKind`, and add the restricted-material blocker to `checkOfferable`.

3. **CI is red because of this PR: `static-checks` fails `lint:datetime`.**
   - **Where:** `packages/artwork-register-contracts/src/bid-item.ts` `laxEstimateText` uses `Intl.DateTimeFormat`, which is banned. Reproduced locally.
   - **Fix:** format the sale day with `@auction/datetime`.
   - **Not this PR:** the other red job, `worker-role-contract`, fails in `DrizzleZohoCutoverLock.tryWithLock` (`worker-store-role-contract.integration.test.ts:816`). The PR does not touch that file, and it passed locally, so it looks flaky. Re-run it.

4. **The old artwork sync can now register an `LAX-OBJ` Product with no Bid item facts, so there are two owners for one record.**
   - **Where:** `parseStockCode` now accepts `OBJ`. `assess-product.ts` (the old `ZOHO_ARTWORK_SYNC_MODE` path) therefore turns a Product with a typed `LAX-OBJ-…` code into a `kind: "object"` entry with `bidItem: null`. Before this PR it was `invalid_stock_code`. The new early return in `zoho-artwork-sync-service.ts` covers existing objects only, not new ones.
   - **Then:** `bidItemOfferBlockers(null)` returns `[]`, so the restricted-material hold is skipped entirely.
   - **Fix:** make `assessProduct` refuse `OBJ` codes, and treat a missing `bidItem` on an object as blocked.

## Should fix before live (fine to ship dark if tracked)

5. **`LAX_Estimate` goes stale when the estimate is edited.** `apps/api/src/services/lot/lot-update.ts` `updateLotMarketingDetails` emits no event, so `listing-triggers.ts` never fires. Zoho shows the old estimate until the nightly reconcile, which breaks "systems always in sync". Attach, detach, reschedule and end are covered. A client rename (`LAX_Consignor`) has the same gap.

6. **The default lot category slug is missing in production.** `design-decorative-arts` (the default for every object, and for Furniture, Ceramics, Glass, Silver and Design) exists in no migration. It is only in dev and demo seeds. `idForSlug` returns null, so most objects get no category without any error. `watches-clocks`, `jewellery`, `antiques` and `sculpture` do exist (0138, 0139).

7. **Some places listed in design 1.2 cannot be reached for objects:**
   - "Sold in the gallery": `sold-in-gallery.ts:147` `planGallerySale` and `listGallerySaleCandidates` are originals-only, and the object branch in the artwork sync returns before `checkGallerySale`. A watch set to Sold in Zoho keeps `LAX_Listing` "Not offered", and the Status sync raises a conflict every night.
   - "In a private sale" and "Sold privately": the private-sale deal and enquiry conversion refuse objects.
   - **Fix:** wire these in, or state in `zoho.md` and the PR body that they are deferred.

8. **Unsold differs from approved flow 2.4.** The design says unsold → Status Available, `LAX_Listing` "Not offered". The PR (and its own test) gives "Withdrawn" for 30 days, then Available. That matches originals today, but the approved design text disagrees. Get the owner's sign-off or change the doc.

9. **"Offer at auction" is hidden for objects in LAX Admin.** `apps/shop-admin/src/server/domain/zoho-register.vm.ts:750` `auctionOfferAvailability` hides it when `kind !== "original"`. `from-zoho-record.client.tsx:112` also describes an object as a print. The row-5 sandbox acceptance ("a watch goes … to a draft lot") cannot be done from the staff screen. Say which PR brings it.

10. **The end-to-end test never runs in CI.** `apps/worker/.../bid-items.integration.test.ts` needs `MIGRATION_TEST_DATABASE_URL` and `DATABASE_URL_WORKER`. It is not in the `worker-role-contract` job's file list in `.github/workflows/ci.yml`, so it is skipped silently. (It passes locally: 9/9.) Add it to that list.

11. **Migration numbering clashes with open PRs.**
    - `0415_zoho_bid_items` shares its number and journal `idx` 406 with #1693 (`0415_artwork_code_registry_append_only`, `when` 1814097600000).
    - Its `when` 1814011200000 is the same as #1689's `0414_shop_gallery_sale`.
    - `migration-journal.test.ts` (strictly increasing `when`) and the journal merge conflict will catch it. Still, whichever merges second must renumber the file, `idx`, `when`, the rollback's `DELETE … created_at`, and `migration-0415-zoho-bid-items.test.ts`.
    - Nothing on `origin/main` takes 0414 or 0415 today. #1692 has no migration.

12. **The Auction Consignment deal does not follow every consignor change.**
    - When the consignor changes to LAX's own stock, `forConsignment` returns null and the old deal stays on the previous client.
    - `artwork_register.consignor_changed` is not covered by the start-up allowlist rules, so enabling it without `ZOHO_CRM_DEAL_STAGE_AUCTION_CONSIGNMENT` skips with no error.
    - `syncDeal` sets `Eligibility_LAX_Art=true` on a Bid consignor.

## Nits

13. **Internal fields in domain events.** `catalogue_changed` events now carry full `bidDetails` before and after, including the internal `Serial_Number` and free-text provenance. The PII allowlist keeps them out of the admin viewer, but the raw rows keep them.
14. **Leftover category fields.** `toCatalogueBidFields` keeps every category field present on the row, not only the item's own category, despite what `BidItemDetails` says.
15. **Proposed consignor still returned.** `artwork-consignor.service.ts` returns `proposedConsignor` even after a consignor is set. The design says it is ignored once `LAX_Consignor` is filled.
16. **Clearance values and audit.** The clearance body schema allows a fixed list of four values, so a new Zoho picklist value can never be cleared. The staff audit is written outside the register transaction.
17. **`LAX_Estimate` sent early.** `OPEN_LOT` includes `draft`, so the estimate is sent while the lot is attached but not yet published. The design says "attached to a sale and published".
18. **Switching back to off.** Moving `ZOHO_BID_ITEMS_MODE` from live to off leaves `LAX_Consignor` and `LAX_Estimate` frozen in Zoho.

## Checked and correct

- **Off by default:** `ZOHO_BID_ITEMS_MODE` defaults to `off`, and off reads Products exactly as before (no new COQL fields). `dry_run` requires the catalogue sync not off. `live` requires the catalogue sync and the listing both live. Bid items are reported, never applied, while the mode is not live, even when the catalogue is live. The consignment deal is off by default (empty stage).
- **Inbound sync reads:** `Item_Type`, `Maker`, `Maker_Code`, `Materials`, condition, provenance, `Restricted_Material`, `Proposed_Consignor` and the section 5 fields. Register kind is `object`, `item_type` is checked against kind, and the `LAX-OBJ-{WAT|JWL|OBJ}-{maker|GEN}-{YY}-{NNNN}` shape is enforced by a DB check and `assertSeries`.
- **Code issuing:** codes come only from `issue()` (shared series advisory lock, `issuedByLax: true`, so the conflict offers only "Keep LAX's"). They are written back through the existing stock-code write-back under the `zoho_listing` lock, with a compare just before the write and a retry. A typed code on a new item is a hold (reproduced). A changed code or maker segment after issue is a hold.
- **Concurrency:** two concurrent nightly passes plus a webhook notice on a new watch gave exactly one register row and one code (reproduced).
- **Idempotency:** two further full passes changed no register version and made no Zoho write (reproduced).
- **Clearance path:** Administrator only, with step-up. Compare-and-set under `FOR UPDATE`. A DB check ties `cleared` to `restricted_material`. A→B→A does not revive the clearance (the PR's own test, passing). The lapse is recorded in history. Restricted material does not stop the record being applied, only the offer.
- **Consignor ownership:** `LAX_Consignor` is written only from the consignor link (`consignor_changed`, the register id only, in the same transaction), with the Status compare-and-set unchanged. `Proposed_Consignor` is never written and is not a hold.
- **Prefill:** `Serial_Number` never reaches the lot.
- **Field ownership:** the new fields in `field-ownership.ts` are all Zoho-owned, with no field owned by both systems.
- **Reuse:** the 3a/3b sync, hold store, record lock, ledger and `issue()` are reused, not duplicated.
- **Database:**
  - `db:migrate` and `db:roles` apply cleanly.
  - `worker_app` gets column-level SELECT on `artwork_consignor_link` only.
  - `0415_rollback.sql` round-trips: rollback, then re-migrate restores the checks. It refuses while objects exist.
  - `migration-0415`, `migration-journal`, `migrate-roles` and the `worker-app-role` contract pass. The one local failure, a cut-over env read, is an environment artefact.
- **UI:** none apart from one domain-event label, so no screenshots were needed.

## Commands run

- `artwork-register-contracts` vitest: 719/719.
- `persistence` artwork-register: 152 passed, 4 skipped.
- Worker `integrations/zoho`, `crm`, `container`: 996 passed. One file failed to load because the exports package was not built in this checkout.
- Worker integration list from the CI `worker-role-contract` job, as `worker_app`: 555/555.
- `bid-items.integration.test.ts`: 9/9.
- shop-api restricted-material route and original-move: 55/55.
- api auction-draft-lot: 21/21.
- `turbo typecheck` on 11 affected packages (48 tasks): pass.
- `turbo build` for worker, api and shop-api: pass.
- biome: pass, 3 warnings.
- `lint:layers`, `lint:deps`, `lint:test-mocks`, `lint:z-schema-transform`, `lint:admin-capability-drift`: pass.
- `lint:datetime`: **fail** (finding 3).
- All tests ran with `--maxWorkers=2` or fewer.

## Fixes after review

Fixed on `feat/zoho-catalogue-pr5-bid-items` (origin/main merged in first, no rebase; one push per fix). Every fix has a permanent test; the data, concurrency and idempotency ones run against Postgres.

### Blocking

1. **Restricted_Material change while another hold is open.** Fixed in `3404959c`.
   - **Fix:** a new repository call, `applyRestrictedMaterialFromZoho`, runs on the hold path of `applyBidItem`. Under the row lock it writes only Zoho's `Restricted_Material` and ignores a read older than the register. When the value differs from the clearance, it drops the clearance and records `restricted_material_clearance_lapsed`. Nothing else on the held record is applied.
   - **Tests:**
     - `bid-item-register.integration.test.ts` covers Postgres behaviour: applied with the clearance lapsed, unchanged, stale, `not_a_bid_item`, the unknown value `Coral`, and a stale Ivory clearance refused with `value_changed`.
     - `bid-items.integration.test.ts` reproduces your scenario as `worker_app`: clear Ivory, then one Zoho edit sets `Tortoiseshell` and `Maker_Code=QQQ9`. The register now reads Tortoiseshell with no clearance, `auctionOfferBlockers` blocks, and the stale clearance is refused. It then sets `Coral`, and a second pass changes nothing (idempotent).
     - The test fails without the fix.
2. **Publish and re-offer skipped the restricted-material check; the re-offer guard covered originals only.** Fixed in `3424fd71`.
   - **Fix:** `checkOfferable` applies `bidItemOfferBlockers` to Bid items. It does so for a new place and for the place that already holds the offer (publishing a draft, or a re-offer to the underbidder). The refusal reason is the new `restricted_material`. `RegisterArtworkPlaceGuard` refuses Zoho Sold or Reserved for every one-off kind (`isOneOffKind`).
   - **Tests:**
     - `offer-lock.test.ts`: publishing a draft after the clearance lapsed is refused, a re-offer at the same lot is refused, cleared and None items are allowed, and Sold or Reserved Bid items are refused.
     - `register-artwork-place.guard.test.ts`: a watch Sold or Reserved in Zoho is refused for the underbidder, and so is uncleared material.
     - `bid-items.integration.test.ts`: `offers.offer(...)` is refused with `restricted_material` after the lapse.
3. **`lint:datetime` red.** Fixed in `f148825e`.
   - **Fix:** `laxEstimateText` formats the sale day with `formatDayMonthOnly(…, LONDON_TIME_ZONE)` from `@auction/datetime`.
   - **Tests:** `bid-item.test.ts` checks the London day across the BST boundary and the house month spelling (`Sep`). `pnpm lint:datetime` passes.
4. **The artwork sync could register an `LAX-OBJ` Product with no facts.** Fixed in `66699fa1`, and the offer side in `3424fd71`.
   - **Fix:** `assessProduct` treats an `OBJ` code as `invalid_stock_code`, as before this PR, and leaves no stock code or kind in the change. `bidItemOfferBlockers(null)` now blocks.
   - **Tests:** `assess-product.test.ts` (typed `LAX-OBJ` code refused), `bid-item.test.ts` and `offer-lock.test.ts` (an object without facts is blocked, an original is not).

### Should fix before live

5. **`LAX_Estimate` and `LAX_Consignor` went stale.** Fixed in `09571908` and `f80bf04c`.
   - **Estimate:** `updateLotMarketingDetails` publishes a new `lot.estimate_changed` event (lot and sale ids, no PII) when the estimate really changes. The event is in the registry, the PII allowlist and the admin labels, and the Zoho listing consumer refreshes that lot's item.
     - Tests: `lot.service.test.ts` (published on change, not for the same estimate or another field, published on clear) and `listing-triggers.test.ts`.
   - **Consignor rename:** the only rename of a consignor party in LAX is the identity purge's pseudonym. The purge now writes `artwork_register.consignor_changed` in its transaction for each Bid item that party consigned (producer `shop-api` added to the registry).
     - Test: `anonymise-shop-personal-data.integration.test.ts` (Postgres, `shop_app`). Only the purged client's watch is announced, not their original and not another client's watch.
6. **Default category missing in production.** Fixed in `a7801735`.
   - **Fix:** migration 0416 inserts `design-decorative-arts` with the seeds' id and `ON CONFLICT DO NOTHING`. The rollback keeps it, because lots may reference it.
   - **Tests:**
     - `migration-0416-zoho-bid-items.test.ts` checks the insert and that the rollback does not delete it.
     - `bid-items.integration.test.ts` checks, after `db:migrate` alone, that every slug `BID_LOT_CATEGORY_MAP` names exists.
7. **Places in design 1.2 for objects.** Fixed in `7e884315` (gallery); the rest is documented in `f485c89d`.
   - **Gallery sale:** `planGallerySale`, `listGallerySaleCandidates` and the artwork sync's object branch now take Bid items. A watch sold in Zoho is recorded as sold in the gallery, so there is no nightly Status conflict.
     - Tests: `sold-in-gallery.test.ts` and `bid-items.integration.test.ts` (Zoho Sold is recorded once, `LAX_Listing` shows "Sold in the gallery", a second sweep changes nothing).
   - **Private sale and Sold privately:** deferred with private sale for Bid items, and now stated in `zoho.md` and the PR body.
8. **Unsold differs from flow 2.4.** Not changed in code.
   - **Why:** the design disagrees with itself (2.4 says Available / Not offered; 1.2 lists `Withdrawn` among the objects' places), and this run could not get the owner's sign-off.
   - **Done instead:** the code keeps the originals' behaviour, and `zoho.md` and the PR body mark it as an owner decision.
9. **"Offer at auction" hidden for objects in LAX Admin.** Documented in `f485c89d` as PR 4 scope (the registry, clearance and Bid item screens). Until then the API is the only path. Not changed here because no UI is in this PR.
10. **The end-to-end test never ran in CI.** Fixed in `a50621a0`.
    - **Fix:** `bid-items.integration.test.ts` is added to the `worker-role-contract` job's list.
    - **Test:** `catalogue-ci-coverage.test.ts` fails when any catalogue `*.integration.test.ts` is missing from that job. It was checked by removing the entry and seeing the test fail.
    - **Run:** the whole job list, on a fresh database built like CI's, passes: 19 files, 693 tests. One assertion in my new gallery step depended on the shared sweep count and was made per item (`c0e57f3d`).
11. **Migration numbering.** Fixed in `5921b8bc`.
    - **Fix:** the migration is now `0416_zoho_bid_items` (SQL, rollback, test file, schema, role and doc references). The journal entry is idx 407 with `when` 1814184000000, after #1693's `0415` (idx 406, 1814097600000) and #1689's `0414` (1814011200000). The rollback deletes its own `when`.
    - **Test:** `migration-0416-zoho-bid-items.test.ts` asserts the entry sits after both.
    - **Checks:** `migration-journal`, `db:migrate`, `db:roles` and `verify-migration-pairs` pass.
12. **Auction Consignment deal.** Fixed in `6e1fa26f`.
    - **Consignor changes to LAX stock, or to a client with no account:** the mapper sends `deal_stage` with the new `ZOHO_CRM_DEAL_STAGE_AUCTION_CONSIGNMENT_ENDED` (default empty), so the deal no longer stays on the previous client. `forConsignment` returns `consignor: "lax"` instead of null.
    - **A new client:** `deal_upsert` with `stageOnUpdate` moves the deal's Contact and stage. The ledger subject follows, so the earlier client's erasure cannot remove the new client's deal.
    - **Start-up rules:** `zohoCrmAllowlistIssues` requires both consignment stages and the pipeline when `artwork_register.consignor_changed` is allowlisted, and the erasure rule applies to it.
    - **Eligibility:** the consignor is patched `Eligibility_LAX_Bid`, never LAX Art.
    - **Tests:** `bid-item-writes.test.ts` (mapper), `crm-deal-sync-handler.test.ts` (Bid eligibility; client A, then LAX, then client B reopens the deal with B's Contact and ledger subject), `zoho-crm-config.test.ts` (allowlist), and `bid-items.integration.test.ts` (`forConsignment` for LAX stock as `worker_app`).

### Nits

13. **Internal fields in events.** Fixed in `3ad6cc82`.
    - **Fix:** `catalogue_changed` carries `bidDetailsForEvent(...)`, which leaves out `Serial_Number` and withholds the provenance text. The register keeps the full facts.
    - **Tests:** `bid-item.test.ts` and `bid-item-register.integration.test.ts`, which reads the stored event payload in Postgres.
14. **Leftover category fields.** Fixed in `3ad6cc82`.
    - **Fix:** `toCatalogueBidFields` keeps only the fields of the item's own `Item_Type` (`ownCategoryFields`).
    - **Tests:** `to-catalogue-records.test.ts` and `bid-item.test.ts`.
15. **Proposed consignor returned after a consignor is set.** Fixed in `e923f1f4`: it is no longer returned once a consignor exists. Test: `artwork-consignor.service.integration.test.ts` (Postgres).
16. **Clearance values and audit.** Fixed in `4aea432b` and `b0c2c950`.
    - **Audit:** the clearance and its staff audit now commit in one transaction (`createRestrictedMaterialClearanceTransaction`; the register's transaction nests).
    - **Values:** the fixed list is deliberate. An unknown Zoho value is an `unknown_code` hold fixed in Zoho. The list is now pinned to `RESTRICTED_MATERIAL_VALUES` by a test, so the two cannot drift.
    - **Test:** `drizzle-restricted-material-clearance.integration.test.ts` (Postgres, `shop_app`). A failed audit leaves no clearance, and a successful one writes both.
17. **`LAX_Estimate` sent early.** Fixed in `0c3065c9`: it is sent only for a published lot (scheduled or active). Tests: `bid-item-writes.test.ts` and `bid-items.integration.test.ts` (draft lot sends no estimate, publish does).
18. **Switching back to off.** Documented in `f485c89d`, not changed in code.
    - **Why:** `off` must not write to Zoho fields that may not exist.
    - **Documented:** `zoho.md` says the two fields keep their last values and how to handle that.

### Also done

- Merged `origin/main` into the branch (no rebase).
- Gates:
  - Typecheck on 10 packages (47 tasks), and build for worker, api and shop-api: pass.
  - `biome check .`: pass.
  - Lints `datetime`, `deps`, `layers`, `admin-capability-drift`, `z-schema-transform`, `test-mocks`, `client-boundary` and `lib-admin-boundaries`: pass.
  - `db:migrate`, the probe seeding and `db:roles` on a fresh database, then the `worker-app-role` contract: pass.
- Still failing as on `origin/main`: `crm-deal-naming-reader.integration.test.ts` (`shop_order_line_target_xor` fixture).
- The PR body is updated: migration number, the fixes, the owner decision on unsold, and the generated footer removed.

## Final recheck (head c0e57f3d)
Verdict: FIX FIRST

1. **The PR no longer merges into `main`.** #1689 (`0414_shop_gallery_sale`) merged after the fixes, and the branch does not contain `origin/main` (`fdeb00ba`). GitHub reports it as not mergeable, with two conflicts:
   - `packages/db/drizzle/meta/_journal.json`: keep main's `0414` (idx 406) and then `0416_zoho_bid_items` (idx 407, `when` 1814184000000).
   - `packages/shop-contracts/src/admin-artwork-register.ts`: keep the PR's `kind` union with `object`, and main's comment wording ("Open in Zoho").

   I resolved both in a local trial merge, which was not committed or pushed. On that tree:
   - Typecheck on 10 packages (47 tasks) passes.
   - A fresh `db:migrate`, probes and `db:roles` run cleanly.
   - `migration-0414`, `migration-0416`, `migration-journal`, `migrate-roles` and `worker-app-role` pass: 150 tests.
   - The CI `worker-role-contract` file list passes as `worker_app`: 19 files, 694 tests.
   - `artwork-register-contracts` passes 728 tests, worker zoho and crm pass 741, and the shop-api register, admin, purge and clearance tests pass 356.

   So the resolution is mechanical. **Fix:** merge `origin/main` into the branch (no rebase), push, and let CI go green on the merged head.

2. **Merge order is a hard condition, not only a numbering choice.** #1693 (`0415`, `when` 1814097600000) is still open and also conflicts with main. `migrate-runner.ts` throws "Migration history is missing … manual reconciliation is required" if `0416` is applied before `0415`. So:
   - #1693 must merge (and deploy) before this PR, or
   - if this PR goes first, `0416` must take #1693's place in the order (renumber), and #1693 renumbers after it.

   Once #1693 merges, merge `origin/main` into this branch again so the journal reads 0414, 0415, 0416 in order.

Everything else holds on head `c0e57f3d`:

- **CI:** all 41 checks pass (`ci-result` success; `art-browser-gates` skipped by path filter). `static-checks` and `worker-role-contract` are now green.
- **Each fix was re-proved, not just re-run.** I re-ran each reviewer scenario on the head, where it passes. I then reverse-applied only that fix's source hunks in a local copy (never pushed), and the scenario failed again:
  - 1 (Restricted_Material while held): `bid-items.integration.test.ts` fails "drops the clearance when Restricted_Material changes in the same edit as a held field" without the `applyRestrictedMaterialFromZoho` call. With it, 12/12 pass, including a re-run on a used database.
  - 2 (publish and re-offer): without it, 4 tests fail in `offer-lock` and `bid-item`, and 1 in `register-artwork-place.guard`. With it, 728/728 and api reoffer 108/108. I also checked that `markSold` and `withdraw` do not go through `checkOfferable`, so a lapse mid-auction cannot block recording the result. The real publish path (`OfferLockLotLifecycleRecording.recordPublished` → `offer`) returns 409.
  - 3: `lint:datetime` flags `bid-item.ts` with the fix reverted and passes with it.
  - 4: `assess-product.test.ts` "refuses a typed LAX-OBJ code" fails without the fix.
  - 5: the `lot.service.test.ts` estimate test fails without the fix. The sink is wired in `create-lot-catalog-services.ts`.
  - 7: `sold-in-gallery.test.ts` fails without the fix.
  - 10: removing the CI entry fails `catalogue-ci-coverage.test.ts`.
  - 12: three tests fail without the fix, in `crm-deal-sync-handler` and `zoho-crm-config`.
  - 15: `artwork-consignor.service.integration.test.ts` fails without the fix (Postgres, `shop_app`).
  - 17: `bid-item-writes.test.ts` fails without the fix.
- **Owner rules:**
  - One owner per field: a typed `LAX-OBJ` code is refused by the artwork sync, and new fields stay Zoho-owned.
  - `LAX-OBJ` codes: still issued only by `issue()` under the series lock, with the compare write-back unchanged.
  - Restricted_Material: re-held on change, including inside a held edit.
  - `LAX_Consignor`: comes only from the consignor link.
  - The intake → code → write-back → consignor → draft → publish → sold/unsold walk passes in both systems at each step.
  - Idempotency: a second full pass changes nothing.
- **Defaults:** `ZOHO_BID_ITEMS_MODE` is `off`, and both consignment stages default to empty.
- **Migration on a fresh database:**
  - `0416_rollback.sql` round-trips: the columns are gone and the ledger row deleted, `design-decorative-arts` is kept, and re-migrate plus `db:roles` twice restores it.
  - `worker_app` has column-level SELECT on `artwork_consignor_link` (`register_id`, `consignor`, `party_id`, `set_at`) and nothing table-wide.
- **Gates on the head:**
  - Typecheck on 10 packages (47 tasks) and build for worker, api and shop-api (35 tasks): pass.
  - `biome check .`: pass, 3 warnings.
  - The lints `datetime`, `deps`, `layers`, `admin-capability-drift`, `z-schema-transform`, `test-mocks`, `client-boundary` and `lib-admin-boundaries`: pass.
  - Persistence artwork-register passes serially on a fresh database: 155 passed, 4 skipped.
  - All tests ran with `--maxWorkers=2` or fewer.
- **Nit, not blocking:** `applyRestrictedMaterialFromZoho` does not advance `zoho_modified_at`. An out-of-order older read between the register's version and the held edit could put back the older material value until the next pass. It cannot revive a clearance, because the clearance is tied to the value and was dropped, so the item stays blocked. No real Zoho org was contacted.

## Merge with main after #1693
Verdict: SHIP

#1693 merged at 12:38 UTC as `ba9db795`. #1692 (the order mirror, PR 3c) had merged just before it, so `origin/main` brought in both. I merged `origin/main` into the branch with no rebase (merge commit `4d9409c9`) and added one fix commit (`87b9a4b6`). Both are pushed normally. The branch now contains `origin/main`.

**Conflicts and how I resolved them:**

- `packages/db/drizzle/meta/_journal.json`: the journal now ends with:
  - `0414_shop_gallery_sale` (idx 406, `when` 1814011200000)
  - `0415_artwork_code_registry_append_only` (idx 407, `when` 1814097600000), from #1693
  - `0416_zoho_bid_items` (idx 408, `when` 1814184000000)

  The `when` values only go up. 0416 moved from idx 407 to 408 because 0415 now holds 407.
- `packages/shop-contracts/src/admin-artwork-register.ts`, in both places: kept the PR's `kind` union with `object`, and main's comment wording ("Open in Zoho").
- `.github/workflows/ci.yml`, worker_app job (new, from #1692): kept the union of both lists, so it has main's `order-run-facts.integration.test.ts` and the PR's `bid-items.integration.test.ts`. That makes 20 files.
- `apps/worker/src/env.ts` (new, from #1692): kept both sets of start-up checks. The PR's `ZOHO_BID_ITEMS_MODE` checks come first, then main's `ZOHO_ORDER_MIRROR_CATALOGUE_MODE` checks. Each block is closed separately.
- `docs/integrations/zoho.md` (new, from #1692): kept both sections. "Catalogue master: the order mirror" comes first, then "Catalogue master: Bid items".

**A conflict git did not flag, from #1693.** Migration 0415 makes the code registries append-only for every role, the owner included. The cleanup in `bid-items.integration.test.ts` ran `DELETE FROM artwork_code_registry_maker`, which now fails with 23001. Fix `87b9a4b6`: the test keeps its maker code, which matches what #1693's own tests do. `beforeAll` already picks a maker code that is free in the database, so a re-run takes another. No other test or source file updates or deletes rows in a code registry.

**Evidence on head `87b9a4b6`:**

- **Migrations on a fresh database:** `db:migrate`, the worker role-contract probe seed and `db:roles` all ran cleanly. All 408 migrations are applied, the last being 0416. The 0416 columns and 0415's six triggers are present.
- **0416 rollback:** `0416_rollback.sql` round-trips on a fresh database. The columns are dropped, the ledger row goes (407), and 0415's triggers stay. Re-migrating, then running `db:roles` twice, restores it (408). On a used database the rollback correctly refuses while Bid items exist.
- **db tests:** `migration-0414` (unit and integration), `migration-0415` (unit and integration), `migration-0416`, `migration-journal`, `migrate-roles` and `worker-app-role`: 8 files, 156 passed, none skipped.
- `scripts/ci/verify-migration-pairs.mjs`: exit 0.
- **Worker zoho, crm and env tests:** 1117 passed, 1 skipped. One file fails: `crm-deal-naming-reader.integration.test.ts`, on `shop_order_line_target_xor`. It is pre-existing: the file is identical to main, the constraint dates from 0185/0342, and the file is not in CI.
- **CI worker_app list (20 files) as `worker_app`:** 707/707 on each of three fresh databases.
- `artwork-register-contracts`: 738/738.
- **shop-api** (`SHOP_V1_INTEGRATION_REQUIRED=true`, none skipped):
  - Register, clearance, purge and registry tests: 29 files, 493/493.
  - Every `admin` test: 70 files, 1539/1539.
- **Typecheck** on the 10 changed packages (47 tasks): pass.
- **Build** for worker, api and shop-api (35 tasks): pass.
- **biome:** pass, 3 warnings.
- **Lints** `datetime`, `deps`, `layers`, `admin-capability-drift`, `z-schema-transform`, `test-mocks`, `client-boundary` and `lib-admin-boundaries`: pass.
- All tests ran with `--maxWorkers=2` or fewer.

**A flake on main, not caused by this PR.** Two worker_app tests fail on a database that earlier runs have left data in:

- `catalogue-migration` "closes only the consumer's open group deliveries": `closeOpenForEventTypes` returned 3 with `limit: 2`.
- `catalogue-live` "applies a record once…".

The same thing happens on unmodified `origin/main` with main's own list: 4 of 4 runs on a used database failed, and 3 of 3 on a fresh database passed. Those test files and `drizzle-domain-event-delivery.repository.ts` are identical between main and this branch. The likely cause is that `UPDATE … WHERE id IN (SELECT … LIMIT n FOR UPDATE SKIP LOCKED)` can touch more than `n` rows, depending on the plan. CI uses a fresh database per job, so it should not trip, but it is worth fixing in a separate PR.

One earlier full run, on a database already used by other suites, failed `catalogue-live` at suite setup. It did not happen again in three fresh-database runs, and that test passes alone and next to `bid-items`.

**Docs, not blocking:** the "Not in this PR" paragraph of the Bid items section still lists "the order mirror (3c)", which has now merged. The wording is correct about scope (the mirror does not handle Bid items) but could be reworded.

**Remaining condition:** CI has to go green on `87b9a4b6`. When I checked, GitHub still showed mergeability as computing. No real Zoho org was contacted.
