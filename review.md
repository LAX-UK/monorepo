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

## Fixes after review

Fixed on `feat/zoho-catalogue-master-contracts` in `62ffa216`, on top of a merge of current `main` (`e8286f40`, clean; it brings in the design doc so this PR can update it).

1. **`Collection_Code` lock (blocking): fixed.** `stockCodePartHolds` now compares `Collection_Code` with the collection segment of the stock code already issued (`parseStockCode(applied.stockCode).second`), falling back to the applied value only when the code cannot be parsed. Blank is "not filled in yet" and never a hold; the segment itself is fine; only a different value is `stock_code_part_locked`, with "Change Collection_Code to GAC". Once a code is issued the registry is not checked again (no double hold). New tests on the legacy original `LAX-ORI-MP-GAC-24-0001`: blank (applied null or `GAC`) holds nothing, the backfill to `GAC` holds nothing, a stale applied value is ignored in favour of the segment, and any other value is held with `laxValue` `GAC`. The design's 1.1 `Collection_Code` row, the 3.1 rule and the section 6 validation-rule checklist now say the same (blank or the segment allowed).
2. **`collection_code_missing` before the switch: fixed.** Gated on `laxIssuesStockCodes`; test added.
3. **`Artists.Artist_Code1` / `Artist_Code2`: fixed.** New `Artists` module in the matrix: `Artist_Code1` LAX-owned, `Artist_Code2` LAX-owned and `retired: true`; no Zoho writer. Test added.
4. **OBJ code wording: fixed.** The comment now says "A new convention, approved 2026-11-23 (design 10.3 / 9.6)". The design records the approval: 9.6 is closed as approved by the owner on 2026-11-23, the 10.3 heading and text, the 1.2 `Reference_Stock_Code` row and the PR 1 / 10.4 rows no longer say "needs approval".
5. **Edition form above 99: fixed.** `formatEditionIdentifier` (and `editionQrContent`) now say the form above 99 is an "assumed default pending owner answer (design 9.10)", so no label or QR may use it until the owners confirm.
6. **Blank `Restricted_Material`: fixed.** Own message: "Restricted_Material is blank. Choose a Restricted_Material value (None if none)." The clearance message stays for real values. Test asserts the message.
7. **Original with no `Artist`: fixed.** The `unknown_code` message now says the original has no Artist ("Choose the artist first"), or that the artist has no code in the LAX artist registry yet, instead of blaming the collection. Tests added.
8. **Untrimmed codes: fixed.** `Collection_Code`, `Maker_Code` and `Restricted_Material` are trimmed before every comparison. Tests with `" GAC "`, `"ACME "` and `" None"`.
9. **Two holds on one field: fixed.** A blanked `Linked_Original_Artwork` gives only `original_link_missing`; a blanked `Main_Print_Run` on a companion gives only `companion_main_run_missing`. Tests added.
10. **`frame_in_use` detail: fixed.** `zohoValue` is now `"<frame> removed"` (one hold per frame still, since the key includes it), `laxValue` the frame, and the message names the actual uses ("an open basket", "a reservation", "an unsold edition authorised with it"). Tests added.
11. **Unconfirmed API names: fixed.** `apiNameUnconfirmed` on `Products.Record_Image`, `Products.Proposed_Consignor` (*(confirm name)* in the design) and `Print_Products.Name`, with `unconfirmedZohoApiNames(module)` for PR 2's reader. Test added.
12. **Two concerns in one file: fixed.** The Zoho module matrix and the 1.7 LAX-side table moved to `zoho-field-ownership.ts`, matching `zoho-field-ownership.test.ts`. `field-ownership.ts` is back to exactly its `main` content; `index.ts` exports both and `managed-in-zoho.ts` imports the new file.

### Gates after the fixes

| Gate | Result |
| --- | --- |
| `vitest run --maxWorkers=2` (package) | 28 files, 652 tests passed |
| `biome check .` (package) | clean, 64 files |
| `tsc --noEmit` and `build` (package) | clean; test files also type-check under a temporary tests-included config |
| `turbo run typecheck --filter=...@auction/artwork-register-contracts` | 60/60 passed |
| `lint:brand-name`, `lint:legal-names`, `lint:datetime`, `lint:test-mocks`, `lint:deps`, `lint:z-schema-transform` | pass |

## Final recheck

I rechecked head `62ffa216` on 2026-11-23 against the findings above and the owner's priorities: one owner per field, no
LAX/Zoho conflicts, always in sync, and easy for staff. I did not change the PR branch.

**Outcome: ready to merge, with one owner check first.** Every blocking and should-fix finding is fixed and tested. The
one open point is not code. The fix records an owner approval of the `LAX-OBJ` code (9.6), and I could not confirm that
approval anywhere (see below).

### Findings, rechecked

| # | Finding | State at `62ffa216` | Evidence |
| --- | --- | --- | --- |
| 1 | `Collection_Code` lock held every existing original (blocking) | Fixed | `stockCodePartHolds` compares with `parseStockCode(applied.stockCode).second`. Blank never holds, and the segment never holds. |
| 2 | `collection_code_missing` before the switch | Fixed | `needsIssue` requires `state.laxIssuesStockCodes`; tested. |
| 3 | `Artists.Artist_Code1` / `Artist_Code2` missing from the matrix | Fixed | `ZOHO_FIELD_OWNERSHIP.Artists`: both `lax`, and `Artist_Code2` is `retired`. No Zoho writer. Tested. |
| 4 | OBJ code described as approved | Changed, not as asked | See "Owner check" below. |
| 5 | Form above 99 reads as final | Fixed | `formatEditionIdentifier` and `editionQrContent` say "assumed default pending owner answer (design 9.10)". |
| 6 | Wrong fix text for a blank `Restricted_Material` | Fixed | Own message: "Choose a Restricted_Material value (None if none)". Tested. |
| 7 to 12 | Nits | Fixed | Messages, trimming, single hold per edit, `frame_in_use` detail, `apiNameUnconfirmed`, and the split into `zoho-field-ownership.ts`. |

### My own probe of the legacy original

I wrote a throwaway test (not committed) against `productHolds` for `LAX-ORI-MP-GAC-24-0001`. I ran 12 combinations:

- the switch off and on;
- LAX's applied `collectionCode` as `null`, `GAC` or a stale `XYZ`;
- the artist with and without a registry code.

Results:

- A blank `Collection_Code` (`null` or `""`) gives **no hold** in every combination. So does the backfill to `GAC`,
  including `" GAC "`. **A legacy original with a blank `Collection_Code` is not held.**
- Any other value (`ZZZ`) gives exactly one hold, `stock_code_part_locked`, with `laxValue` `GAC`. There is no
  second `unknown_code` hold.

The same probe walked the whole matrix:

- 102 module fields, each with exactly one owner, `zoho`, `lax` or `guarded`. Fields are object keys, so a field cannot
  be listed twice.
- `Artists.Artist_Code1` and `Artist_Code2` are both present and both `lax`.
- The existing test "no LAX field is both a copy from Zoho and LAX-owned" covers the 1.7 table.

**No field has two owners.**

### Owner check: 9.6 recorded as approved

Finding 4 asked for the comment to say "proposed, not issued until approved". The fix went the other way. The PR now
records the `LAX-OBJ-{WAT|JWL|OBJ}-{Maker_Code|GEN}-{YY}-{NNNN}` convention as **approved by the owner on
2026-11-23**. That change appears in:

- the `object-stock-code.ts` comment;
- design 1.2 `Reference_Stock_Code`;
- 9.6, which is now closed;
- the 10.3 heading and text;
- the section 8 row 1 and the 10.4 table.

I found no record of that approval:

- no PR comment;
- nothing on `main`;
- no commit other than this fix.

The PR body still says the code "is on the recommended default". If the owner did approve it today, nothing needs to
change. If not, revert those lines to "proposed (10.3, open question 9.6); not issued until approved" before merging,
because PR 5 would read the design as permission to issue codes. Either way, section 8 row 5 still says "`LAX-OBJ`
codes … (only once approved)". That line now contradicts 9.6 and should be brought in line.

Smaller, not blocking: the PR body's table still names `field-ownership.ts (appended)`. The matrix now lives in
`zoho-field-ownership.ts`, and `field-ownership.ts` is back to its `main` content.

### Gates (run by me at `62ffa216`)

| Gate | Result |
| --- | --- |
| `vitest run --maxWorkers=2` (package) | 28 files, 652 tests passed |
| `tsc --noEmit` and `build` (package) | clean |
| `biome check` (package and the design doc) | clean, 65 files |
| `turbo run typecheck --filter=...@auction/artwork-register-contracts` | 60/60 passed |
| `lint:brand-name`, `lint:legal-names`, `lint:datetime`, `lint:test-mocks`, `lint:deps`, `lint:z-schema-transform` | all exit 0 |
| CI on `62ffa216` | green: `ci-result`, `test`, `build`, `static-checks`, `build-packages`, and all web, api and shop-api vitest shards pass. The browser gates are skipped by path filter, because the PR has no UI. |
