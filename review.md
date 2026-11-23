Verdict: FIX FIRST

# Review of PR #1611: Zoho catalogue master: contracts

Reviewed head `da3205da` (one commit) against design `docs/design/zoho-catalogue-master.md` on `main` (`0025b9df`), section 8, row 1. The branch was cut from `e1c9e8ab`, before #1574 was merged. Its merge with current `main` is clean, and its merge with #1589 (`feat/open-edition-collector-share`) is also clean.

## Gates (run on the merge of the PR into current `main`)

| Gate | Result |
| --- | --- |
| `pnpm --filter @auction/artwork-register-contracts test -- --maxWorkers=2` | 28 files, 637 tests passed |
| `biome check .` (package) | clean, 63 files |
| `tsc --noEmit` (package) | clean once `@auction/datetime` is built (a workspace build-order issue, not this PR) |
| `tsc -p tsconfig.json` build (package) | clean |
| Existing tests | unchanged. Only new test files are added, and `formatEditionLabel` keeps returning null above 99 |

## Scope check against PR 1's row

- **Field ownership table** (`field-ownership.ts`): every row of 1.1 to 1.5 and the section 5 category fields is present. Each field has one owner: they are object keys, so a field cannot be listed twice. The only `guarded` field is `Products.Status`. 1.6 modules are kept out of the matrix, and 1.7 has no field that is both `fromZoho` and `laxOwned`. Item-type scoping (`Artist`/`Medium`/`Collection_Code` artwork only, Bid fields Bid only) and owner before and after the flip for `Print_Products` both match the design. The one gap is finding 3.
- **Holds of 3.1** (`catalogue-holds.ts`): every rule in 3.1 has a reason. Each hold has a `waitsFor` from the design's four values, and each reason in `HOLD_REASONS` is exercised in `catalogue-holds.test.ts`. A raise after the first sale is held, and a raise before it is not. A lower open ratio part is not a hold. `LAX_Sync_State` and `LAX_Sync_Issue` are built from the list of reasons on the record.
- **SKU-in-offer**: `skuOfferRefusal` and `offeredSkus` are correct, and a legacy `PRI` group matches its `PRT` SKU.
- **Run role and `LAX_Run_Ref`**: `<Print_Group_ID>-<SIZE>-<PAPER>`. It is derived through `buildPrintSku` and never re-derived (`runRefFor`). A size or paper change is `print_spec_locked`. The ledger key is `group:` for the main run and `run:` for a companion.
- **`item_type` and OBJ code**: `LAX-OBJ-{WAT|JWL|OBJ}-{Maker_Code|GEN}-{YY}-{NNNN}`. It is kept apart from `parseStockCode`, which is reasonable because it leaves current readers unchanged.
- **`managed_in_zoho`**: 409, using the staff-standard copy "Change it in Zoho. It arrives here by itself."
- **Registries (10.4)**: entries are unique and append-only (never renamed, removed or reused), and `GEN` is reserved.
- **Rule 6**: numbered plan and open ratio are separate types.
- **QR builders**: they accept LAX code shapes only, so a URL cannot get through.
- **Edition label above 99**: `formatEditionIdentifier` (see finding 5).
- **Apportionment**: not reimplemented. `apportionmentRatioOf` only maps the Zoho ratio fields to #1589's `RunAllocation`, which has the same `{ buyer, artist, lax }` shape. #1589 is still unmerged, and its current head implements the cumulative largest-shortfall method of 1.3.
- **No wiring and no behaviour change**: confirmed. The changes are additive exports, there are no new dependencies, and nothing calls the new code.

## Findings

1. **Blocking: `Collection_Code` lock puts every existing original on hold.** `stockCodePartHolds` (`catalogue-holds.ts`) compares Zoho's `Collection_Code` with the value LAX "applied last", not with the collection segment of the stock code already issued. `Collection_Code` is a **NEW** field, so it is blank on every existing original. I ran a probe on a legacy original whose code is `LAX-ORI-MP-GAC-24-0001`:
   - if the caller fills `applied.collectionCode` from the code segment (`GAC`), a blank Zoho value gives `stock_code_part_locked`;
   - if the caller leaves it null, the Zoho admin's backfill to `GAC` gives `stock_code_part_locked`.

   Either way, every existing original ends up `Held` with a message telling staff to "change it back". That breaks the owner's "always in sync" and "easy for staff" priorities. The contract also never checks that a filled `Collection_Code` matches the code segment. Fix:
   - compare against `parseStockCode(applied.stockCode).second`;
   - treat blank as not yet filled (no hold, or a clear "Fill in GAC" reason);
   - treat a value equal to the segment as fine;
   - hold only when the value differs from the segment;
   - add tests for these legacy cases.

   The design's Zoho validation rule ("refuses a change when `Reference_Stock_Code` is not blank") has the same backfill problem. Worth noting it for the 4.2 migration and section 6, so that blank → segment is allowed.

2. **Should fix: `collection_code_missing` fires before the switch.** `collectionHolds` raises it for any new original with a blank `Reference_Stock_Code`, even when `laxIssuesStockCodes` is false. Before the switch, LAX does not issue codes and today's outcome is the `missing_stock_code` skip. PR 2's dry run reports "would issue" only in its own mode. Fix: gate the check on `state.laxIssuesStockCodes`, and add a test.

3. **Should fix: `Artists.Artist_Code1` / `Artist_Code2` are not in the ownership matrix.** Section 10.2 makes `Artist_Code1` LAX-written and read-only in Zoho, and retires `Artist_Code2`. Today Zoho staff type both, so after the registry exists this field would have two writers unless the matrix says otherwise. Add an `Artists` module entry (`Artist_Code1`: lax, `Artist_Code2`: retired or lax) with a test. Then the "one owner per field" check covers the field the artist registry exists to protect.

4. **Should fix: the OBJ code is described as approved when it is not.** `object-stock-code.ts` calls `LAX-OBJ-…` an "owner-approved convention". On `main`, the design still says it "needs owner approval before PR 5 issues any" (9.6, 10.3), and the PR body says it is on the recommended default. The pure type is fine to land, but the comment should say "proposed (design 10.3, open question 9.6); not issued until approved". That way no later PR reads it as settled.

5. **Should fix: the form above 99 is an assumption, but the code reads as final.** PR 1's row says "per the owners' answer", but the design has no answer (9.10 is still open). The PR body says so honestly, and `ED 007/120` is a sensible default. The `formatEditionIdentifier` doc comment should still say "assumed default pending owner answer to 9.10", because `editionQrContent` already uses it. Otherwise the first QR labels (PR 4) could ship an unconfirmed form.

6. **Should fix: wrong fix text for a blank `Restricted_Material` on a Bid item.** It raises `restricted_material` with "Restricted_Material is blank. It cannot be offered at auction until an Administrator clears it in LAX." A blank value is not something an Administrator clears: the fix is to choose a value in Zoho. Use a separate message (or reason) for blank: "Choose a Restricted_Material value (None if none)."

7. **Nit: misleading message for an original with no `Artist`.** With a `Collection_Code` set, an original with no artist gives only `unknown_code` "…not in the LAX collection registry for this artist". Say that the artist is missing or has no registry code instead.

8. **Nit: `Collection_Code` and `Maker_Code` are compared untrimmed.** `Item_Type`, `Edition_Type` and `Run_Role` are trimmed. With `"GAC "`, the probe gives `unknown_code`. Trim the same way everywhere.

9. **Nit: two holds on one field.** Blanking `Linked_Original_Artwork` on a run already in LAX gives both `run_link_locked` and `original_link_missing`, so staff see two lines for one edit. Skip `run_link_locked` when the value is blank.

10. **Nit: `frame_in_use` hold detail.** It sets `zohoValue` and `laxValue` to the same frame code. The message says "an unsold edition or an open basket" whatever actually uses the frame. Give the real use, and use something like `"removed"` as the Zoho value.

11. **Nit: invented Zoho API names are not flagged.** The design gives no API name for `Record_Image` (image and attachments) or `Name` (`Print_Products` record name, *(confirm)*). Mark them "(confirm)" in the matrix, as the design does, so PR 2's COQL reader checks them against the org's field list.

12. **Nit: `field-ownership.ts` holds two concerns.** The file now combines the register-field reconcile and the Zoho module matrix plus the 1.7 LAX-side table, about 470 lines. The design names that file, so this is acceptable. A `zoho-field-ownership.ts` split, matching the test file's name, would read better.

## Summary

The contract set is complete for PR 1's row, well typed, pure and well tested. Finding 1 is a correctness issue in a contract the later PRs apply as is: it would hold every existing original once `Collection_Code` exists. Fix it, with findings 2 to 6, before merging.
