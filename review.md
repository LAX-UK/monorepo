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
