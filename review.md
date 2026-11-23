Verdict: CHANGES RECOMMENDED

# Independent review of PR #1574: Zoho CRM as catalogue master

Scope: `docs/design/zoho-catalogue-master.md` and the one-line change to `docs/integrations/zoho.md` on
branch `docs/zoho-catalogue-master`. I checked them against `origin/main` at `aece38ae` and against the
code the design cites. I did not change the PR branch.

The direction is sound. One system is the master for what an item is, LAX owns what happens to it,
LAX issues the identity codes, edition numbers stay in LAX, the webhook carries only a record id and the
worker re-reads the record, a nightly reconcile backs it up, and the migration runs as dry run, apply,
then flip. All of that is standard practice for master data management (MDM) between two systems. Most
of the code references are accurate (list at the end).

The doc should not be approved as written, though. Several claims about the data model do not match the
code. Plans and actuals still overlap in some fields, and one fact ends up with two owners. Most
validation happens after the save, as asynchronous holds, which leaves the master record showing a value
no system is using. The migration plan has an ordering gap and no rollback once the flip is done.

## Changes, ranked (blocking first)

### Blocking

**B1. The print-group offer model does not fit LAX Shop's listing model or its single price.**
- *Finding.* The design puts multi-select `Print_Sizes` and `Print_Papers` and one `Base_Price` on a
  group, and copies them into `print_size`, `print_paper` and `print_price_pence` (section 1.7). In LAX
  each of those is a single column on `shop_artwork` (`packages/db/src/schema/shop-commerce.ts:346-351`),
  so a listing has one size, one paper and one price. Frames are already chosen per order line
  (`framingOptionId`, `shop-commerce.ts:802`, `:1071`), so a multi-select works for frames only. The PR
  plan has no schema change, no per-variant price, and no rule for how a numbered edition of 24 can come
  in four sizes and four papers. In the art market a numbered edition is normally a single physical
  specification.
- *Best practice.* Model the sellable unit the way the commerce system models it. Make one
  `Print_Products` group one physical specification (one size, one paper), with frames as a multi-select.
  If several sizes are needed, use a companion run, which LAX already has (`CompanionRun`,
  `packages/shop-domain/src/edition-run.ts:51`). If several sizes really must share one edition, the owner
  has to decide that first, and the design then needs a price per size and paper (a child module or a
  price-matrix field) and a LAX schema PR.
- *Cost.* Small if sizes and papers become single-select: doc change plus validation. Large if multi-size
  editions are kept: LAX schema, pricing, checkout and SKU changes, and an owner decision.

**B2. The `*_Allocation` fields would hold three different units.**
- *Finding.* Today the outbound mirror writes `Total_Edition_Quantity` and the three allocation fields as
  counts of the edition rows that exist, for open runs too (`drizzle-print-group-facts.reader.ts:52-84`:
  total = collector + artist + LAX rows). Those are actuals. The design redefines the same fields as a
  plan: counts for `Numbered`, ratio parts (10/10/4) for `Open`, with the total blank. LAX's own open
  split is whole percentages that must add to 100 (`OpenSplit`, `edition-run.ts:27`, checked at `:192-194`).
  Section 4.2 migrates "current artist and LAX parts" without saying whether that means percentages or
  counts. And by its own classifier rule, every existing open group in Zoho has a non-zero total, so every
  one of them becomes `matched_differs` and needs a manual fix before the flip. Existing Zoho reports and
  views that read these fields as counts would silently change meaning.
- *Best practice.* One field, one meaning, one unit. Keep `*_Allocation` and `Total_Edition_Quantity` for
  `Numbered` plans only. Add `Open_Ratio_Artist`, `Open_Ratio_Collector` and `Open_Ratio_LAX` (whole
  numbers, shown only when `Edition_Type` = `Open`). Have the migration convert open groups explicitly:
  blank the totals and allocations and write the ratio. Then `matched_differs` is left for real
  disagreements.
- *Cost.* Three new Zoho fields, one classifier rule, one apply step. Less work than settling every open
  group by hand.

**B3. Rounding each batch separately drifts from the ratio, and the held-for-collector state is lost in
Zoho.**
- *Finding.* Largest remainder applied to each batch on its own, with no carry-over, is far off for small
  batches. At 10/10/4, a batch of 1 always goes to whichever holder wins the fixed tie order. A batch of 2
  gives LAX nothing. A batch of 3 gives LAX 33% against its 16.7% share. Gallery restocks are often small
  batches, so the totals drift. The tie order is not stated. The batch-division code is not on `main` (no
  largest-remainder code exists; today's open split is `Math.round` on the artist share,
  `edition-run.ts:271`), so the design is specifying it here. Separately, prints held for the collector
  are counted as `Assigned_To_LAX` in Zoho, so Zoho cannot tell them apart from LAX's own prints. And
  since earlier batches "are not moved" when the original sells, the LAX Admin label "held for the
  collector" promises something that never happens.
- *Best practice.* Apportion cumulatively: after each batch, the cumulative count per holder should equal
  the apportionment of the run's cumulative total, and the new batch takes the difference. Use a
  sequential method that never takes a print back, for example giving each print to the holder with the
  largest shortfall (share × n − allocated). Then the totals follow the ratio whatever the batch sizes. Fix
  the tie order (collector, artist, LAX, or whatever the owner prefers). Add
  `Assigned_Held_For_Collector` to `Edition_Ledgers`, or decide that those prints are simply LAX's and
  drop the "held" label.
- *Cost.* A small pure function and its tests in the collector-share PR, plus one ledger field. One
  product question for the owner: do held prints ever go to the collector?

**B4. The consignor would have two owners.**
- *Finding.* LAX already records the consignor of each register item ("Each original in the register
  names its consignor … changed only with a reason", `packages/artwork-register-contracts/src/consignor-agreement.ts:8-9`),
  and the agreement terms live in LAX. The design adds a Zoho-owned `Consignor` lookup and matches it to
  a LAX client. That is two writers for one fact, which breaks the design's own rule 1, and a mismatch
  becomes a hold.
- *Best practice.* LAX owns the consignor, because it holds the contract. LAX writes it to Zoho as
  `LAX_Consignor`, read-only. If intake staff must record a consignor in Zoho first, treat that value as a
  proposal that LAX confirms when the agreement is attached, and drop it after that.
- *Cost.* One field rename and one direction change in section 1.2 and flow 2.4. Removes a hold type.

**B5. Holds are validated after the save. Validate at entry where possible, and design the hold state
fully.**
- *Finding.* Most hold rules in 3.1 (total below the numbers allocated, a bucket below what is
  allocated, a type change after a sale, a price below the floor, an unknown collection code) are checked
  only after Zoho has saved the record. Zoho then shows a master value that no system uses, so Zoho
  reports are wrong while the hold lasts. Staff find out only by reading a 255-character
  `LAX_Sync_Issue`, which cannot hold several reasons, and the reason may arrive seconds later or the
  next night. Holds only clear "when Zoho is corrected", but some depend on LAX state: an open basket, or
  an original whose intake is still pending. Those need LAX to re-check them, and the design has nothing
  that does. The design reuses `ConflictCard` for holds, but that component is a two-action "Needs a
  decision" card (`apps/shop-admin/src/components/from-zoho/conflict-card.client.tsx:43-58`). A hold has
  no decision to make in LAX, so the card's wording and actions would be wrong for it.
- *Best practice.* Validate at the point of entry in the master system. LAX already writes read-only
  fields to Zoho, so it can also write the limits: `LAX_Highest_Number_Allocated`,
  `LAX_Allocated_COL/ART/LAX` and `LAX_Price_Floor` on `Print_Products`. Zoho validation rules
  (function-based where the old value matters) can then refuse bad edits when staff save. Keep the
  asynchronous hold only as a backstop. For holds:
  - Add a `LAX_Sync_State` picklist (`Waiting for LAX`, `Applied`, `Held`) next to a multi-line
    `LAX_Sync_Issue` that lists every reason.
  - Re-check holds when LAX-side state changes, not only when Zoho changes.
  - Re-queue dependent records (print groups waiting for their original) when that original arrives.
  - Build a separate `HoldCard` (a warning notice, "Open in Zoho", no accept or keep buttons) instead of
    reusing `ConflictCard`.
- *Cost.* About six read-only Zoho fields and three to four validation rules (confirm in the sandbox what
  function-based rules can do in this org's Zoho edition), one small staff component, and a re-check
  hook. That is less staff support than holds that are found late.

**B6. A numbered edition can be enlarged after it has been sold.**
- *Finding.* Flow 2.2 treats "a higher `Total_Edition_Quantity`" as an ordinary later edit. Making a
  limited edition larger after sales or certificates misrepresents the edition to earlier buyers, and the
  certificate and `ED ##/TOTAL` wording LAX produces would change. Today numbered prints are created with
  their numbers when the run is made, so a raise also creates prints the doc does not mention.
- *Best practice.* An edition's size is fixed once it is published, and certainly once the first print is
  sold. Make any change after publishing a hold. Let an Administrator change it only in LAX, with a
  reason and an audit entry, and only before any certificate is issued.
- *Cost.* One more hold rule and test. A product decision for the owner.

**B7. Migration: freeze before apply, roll out to a subset first, and plan a rollback after the flip.**
- *Finding.* In 4.3, apply (step 3) runs before the LAX edit freeze (step 4), so edits made in LAX
  between the two drift with nothing to catch them. Rollback exists only "before step 7". After the
  outbound mirror is retired and Zoho edits have been applied, there is no plan for returning to LAX as
  master, or for what happens to edits made in Zoho after the flip. The flip covers every group at once,
  although the integration already has a `canary` delivery mode (`ZohoDeliveryMode`,
  `apps/worker/src/integrations/zoho/zoho-crm-config.ts:28`).
- *Best practice.* Order the steps freeze → final dry run → apply → verify (dry run shows only `matched`)
  → live. Go live first for a list of allowed groups, then for everyone. Keep the outbound group mirror in
  `dry_run` as a shadow comparison for two to four weeks before deleting the code. Write down the reverse
  path: a script that copies Zoho-owned print fields back into LAX and switches the flag back.
- *Cost.* A step reorder, a group list for the inbound sync, and a small reverse script. A few days.

### Recommended (not blocking)

**R1. `Status` is a field with two writers. Plan to retire it as one.** The code marks `catalogueStatus`
as Zoho-owned (`packages/artwork-register-contracts/src/field-ownership.ts:17`), but LAX writes it by
compare-and-set (`decide-status-write.ts`). It works, but it is the one exception to rule 1, and
`LAX_Listing` already carries the same facts. A later phase could have LAX stop writing `Status`, with Zoho
reports reading `LAX_Listing` or a Zoho workflow deriving `Status` from it. *Cost:* changes to Zoho
reports and views, and one fewer conflict type.

**R2. Fixing identity inputs once a code is issued.**
- `Collection_Code` is "fixed once the code is issued", but nothing in Zoho enforces that. The same goes
  for the `Artist` lookup, which builds the `ART` segment and has no hold on change at all. Add a hold for
  an artist or collection change after the code is issued, plus a Zoho validation rule that applies when
  `Reference_Stock_Code` is not blank.
- Specify what happens when the write-back of an issued code fails. The register row exists (unique
  `zoho_product_id`, `packages/db/src/schema/artwork-register.ts:69`) but Zoho is still blank. The next
  pass must retry the write-back and must not read the blank as a new intake.
- Staff who need the code for a frame-back QR label wait for the round trip. Show "Waiting for LAX" (B5).

**R3. Webhook reliability and latency.**
- Zoho workflow webhooks are not reliably retried. With only the nightly 02:30 pass as a safety net, a
  lost notice leaves LAX up to a day behind. Add an incremental reconcile every 10 to 15 minutes (COQL
  `Modified_Time > watermark`). It costs few credits and keeps the nightly pass as the full sweep.
- Make `modifiedTime` required in the print notice. Without it, two saves in the same minute are deduped
  into one key (`packages/queues/src/zoho-artwork-notice.ts:24-30`), so the second edit can wait for the
  next pass.
- Rate-limit the new route and refuse a `modifiedTime` that is in the future. The QC route does both
  (`apps/api/src/app.ts:209`, `zoho.md` line 489). `/webhooks/zoho/artworks` does neither today.
- Use a separate secret for the new route (the doc already says so).
- State how often each path runs and its expected latency.
- Echo suppression is handled already (`ZOHO_CRM_UPSERT_TRIGGER` defaults to `[]`, `zoho.md:283`). Say
  this explicitly for the new `Print_Products` writes.

**R4. Zoho API limits.** The gateway already reads `X-API-CREDITS-REMAINING`
(`zoho-crm-gateway.ts:338`) and spaces calls through one shared limiter. Add a credit floor: below a set
threshold, live passes stop and only notices are handled. Size the first pass against COQL's maximum
page size. Alert on hold counts, drift counts and reconcile lag (hold count, oldest hold, drift per
night), not only on the Sync health page.

**R5. `Item_Type` and Zoho layouts.** Zoho CRM layouts are chosen when a record is created (by the user,
or by profile defaults). A picklist value does not switch them. Layout rules show and hide fields inside
one layout. So "four layouts selected by `Item_Type`" either needs one layout with layout rules on
`Item_Type`, or `Item_Type` derived from the layout and locked. Otherwise the two can disagree. Do not
reuse `Medium` as "Materials" for objects: reports and the lot prefill would mix the two meanings. Add a
`Materials` field. Keeping Bid items in `Products` is reasonable, because it reuses the sync, Status and
images, but limit the new fields to Bid profiles. `Serial_Number` for watches is security-sensitive and
should be hidden from general profiles, not only kept unpublished.

**R6. Staff UX across systems.**
- The shipped kit and apps use "From Zoho" as the source mark
  (`apps/shop-admin/src/components/artworks/zoho-owned-details.tsx:18`; the kit's own doc comment,
  `packages/staff-ui/src/display/sourced-field.tsx:6`) and "Edit in Zoho" as the button (five places).
  "Open in Zoho" already appears once, in `sold-while-live.ts:77`. The design adds a third wording,
  "Managed in Zoho". Pick one pair, for example "From Zoho" and "Open in Zoho", change every place in one
  PR, and record it in `staff-design-standard.md`.
- `ConflictCard`, `CatalogueChanges` and `ZohoMirrorBadge` live in `apps/shop-admin`, and `WhereItIsChip`
  in `apps/web`. They are not in `packages/staff-ui`, so "existing staff-ui kit, no new visual design" is
  not accurate. Holds on Bid lots (in `apps/web`) need these components moved into the kit, or copies.
- Add a task-to-system map per role: what an intake specialist, a print manager, gallery staff and a Bid
  specialist each do in Zoho, in Shop Admin and in LAX Admin. Staff now work across three surfaces, not
  two.
- Specify loading, empty and error states for "Open in Zoho" when the Zoho record URL is missing or the
  user has no Zoho seat.

**R7. Gallery print sale: reuse what exists.** `shop_sales_channel` has only `shop` and `art`
(`shop-commerce.ts:38`). A `gallery` channel is a schema and reporting change that the PR plan does not
list. Shop Admin already has a "Record a sale made outside the shop" dialog
(`apps/shop-admin/src/components/sales/record-third-party-sale-dialog.client.tsx:26-29`). Extend that
flow, or state why a second one is needed. Also cover the invoice, VAT, card-terminal reconciliation, and
what happens when a gallery sale has no client.

**R8. Base price and floor.** Keeping `Base_Price` in Zoho is fine if the owner wants pricing to sit with
the catalogue. Prevent a price below the floor at entry, using `LAX_Price_Floor` written read-only to
Zoho plus a validation rule (B5), rather than only by a hold. The floor is an artist agreement term, so
show it only to profiles that may see it. If that is not acceptable, keep the base price in LAX. Either
way, say who may change the price, and whether a change while a listing is live needs review in LAX.

**R9. Security and permissions.**
- The integration user should have a dedicated least-privilege profile, not Administrator.
- Administrators can still edit `LAX_*` fields. Log those edits (drift is already counted) and say who is
  told about them.
- Tie a `Restricted_Material` clearance to the value it cleared, so that a later change in Zoho holds the
  item again.
- Confirm that the OAuth scopes needed for `Print_Products` read and update are added before PR 2, using
  the existing scope-health check.

**R10. Smaller gaps.**
- `Edition_Ledgers.Total_Edition` copies the plan and can differ from `Total_Edition_Quantity` during a
  hold. Label it "as applied by LAX", or drop it.
- `Print_Sold` exists on both `Print_Products` and `Edition_Ledgers`. Say which one Zoho reports should
  use.
- The nightly run at 02:30 London time does not exist on the March clock-change night. The job's pattern
  is `30 2 * * *` (`apps/worker/src/jobs/zoho-artwork-sync.job.ts:10`). Confirm the scheduler's behaviour
  on that night.
- PR 6 (naming conventions) is unrelated to the catalogue flip. Move it to its own design note so this
  one stays reviewable.

## Claims checked and confirmed

- `decideStatusWrite` is a compare-and-set, as described.
- `reconcileZohoChange` ignores stale and duplicate changes by `Modified_Time`.
- `CATALOGUE_FIELDS` is correct.
- "Accept Zoho's" is offered only for the stock code (`ZOHO_ACCEPTABLE_FIELDS`).
- The webhook stores a thin, idempotent notice, and the worker re-reads the record.
- The nightly pass runs at 02:30.
- `issue()` takes a per-series advisory lock and has no production caller.
- `printCodeForOriginal`, `issuePrintGroup`, `original_has_several_main_runs`, `print_group_not_a_product`,
  `FULFILMENT_TRIGGER_KINDS` and the `zoho-catch-up-after-live` script all exist as cited.
- `LAX_STANDARD_ALLOCATION` is 10/10/4.
- `print_price_floor_pence` exists.
- `SourcedField` has `source` and `emptyText` props.
- `managed_in_zoho`, `ZOHO_PRINT_CATALOGUE_MODE`, `PRINT_CATALOGUE_MASTER` and
  `superseded_by_zoho_master` do not exist yet; the doc correctly describes them as new.

## Changes after review

Revised on branch `docs/zoho-catalogue-master` (commit `dc81da5b`), with the owner's decisions of
2026-11-22 where a finding offered options. Section numbers refer to the revised
`docs/design/zoho-catalogue-master.md`.

### Blocking

| Finding | Change |
| --- | --- |
| B1. Print-group offer model vs LAX listings | Owner decision: one print edition = one physical spec. `Print_Sizes` / `Print_Papers` replaced by single-select `Print_Size` / `Print_Paper`; one `Base_Price`; `Frames_Offered` stays multi-select, chosen at checkout. Another size or paper is a companion run with its own `Print_Products` record (`Run_Role`, `Main_Print_Run`), its own ledger (`run:{LAX_Run_Ref}`) and a derived `LAX_Run_Ref` (question 9.12). No multi-size editions, no per-variant price, no LAX schema change for pricing. New rule 8; 1.3, 1.5, 4.1, holds in 3.1. |
| B2. `*_Allocation` holding three units | Owner decision: `*_Allocation` and `Total_Edition_Quantity` are numbered-only counts; new `Open_Ratio_Artist` / `Open_Ratio_Collector` / `Open_Ratio_LAX` (whole numbers, shown when Open, default 10/10/4). New rule 6. Migration class `matched_open_convert` blanks the numbered fields and writes the ratio (`OpenSplit` 70/30 → 0/70/30), so `matched_differs` is left for real disagreements; Zoho reports reading the old meaning are listed in the dry-run report (1.3, 4.2). |
| B3. Per-batch rounding drift; held state lost | Owner decision: cumulative apportionment, one print at a time to the largest shortfall, never taken back, ties collector → artist → LAX; same result for any batch sizes, every running total within one print of its share (worked 10/10/4 sequence in 1.3). A ratio change starts a new period. Held-for-collector prints are held by LAX while the original is unsold; on its sale unsold held prints transfer to `COL`, sold ones stay LAX's. `Edition_Ledgers.Held_For_Collector` added (1.3, 1.4, tests in 7). |
| B4. Consignor with two owners | Owner decision: LAX owns it; `LAX_Consignor` read-only in Zoho, written from the consignor agreement. Zoho `Proposed_Consignor` is only a suggestion LAX shows when the agreement is attached; LAX never writes it and it is hidden once `LAX_Consignor` is filled. Consignor hold removed (1.2, 2.4, 3.1). |
| B5. Validation after save; hold state | New rule 7. LAX writes limits to read-only Zoho fields (`LAX_First_Sale`, `LAX_Highest_Number_Allocated`, `LAX_Allocated_COL/ART/LAX`, `LAX_Price_Floor`); validation rules (function-based where the old value matters, to be confirmed in the sandbox), picklists and layout rules refuse bad edits at entry (section 6). Holds designed in full (3.3): several reasons per record, `LAX_Sync_State` picklist, multi-line `LAX_Sync_Issue`, `waits_for` with a LAX-side re-check hook plus the 15-minute safety net, dependent print runs re-queued when their original arrives. New `HoldCard` in `packages/staff-ui` built from `Notice`, `IssueList`, `RelativeTime` and one "Open in Zoho" button, not `ConflictCard` (3.2). What Zoho shows while held: `Held` state, every reason, applied values, "Held by LAX" view (3.1). |
| B6. Numbered edition enlarged after sale | Owner decision: no enlargement after the first sale (validation rule on `LAX_First_Sale`, hold as backstop); a raise before the first sale is allowed and creates the extra numbered prints (1.3, 2.2, 3.1, 6, tests). |
| B7. Migration ordering and rollback | 4.3 reordered: freeze both sides → final dry run → apply → verify (`matched` only) → canary on an allow-list (`ZOHO_PRINT_CATALOGUE_ALLOWLIST`) → live for all → old mirror shadowed in `dry_run` for two to four weeks → retire. Rollback written for each stage, including after the flip: `zoho:catalogue-master-revert` copies Zoho edits back into LAX before switching the flags (PR 3). |

### Recommended

| Finding | Change |
| --- | --- |
| R1. `Status` two writers | Rule 2 notes the exception; retirement as a later phase is open question 9.11. |
| R2. Identity inputs after code issue | `Artist` and `Collection_Code` locked by validation rule once `Reference_Stock_Code` is filled, hold as backstop; failed write-back retried without a second intake; "Waiting for LAX" state (1.1, 3.1). |
| R3. Webhook reliability and latency | 15-minute incremental check; `modifiedTime` required; rate limit and future-time refusal on both routes; own secret; latency per path; echo suppression stated (2.5). |
| R4. API limits | Credit floor, COQL page sizing, alerts on hold count, oldest hold, drift and reconcile lag (2.5). |
| R5. Layouts and fields | One `Products` layout with layout rules on `Item_Type`; new `Materials` field instead of reusing `Medium`; Bid fields limited to Bid profiles; `Serial_Number` hidden from general profiles (1.1, 1.2, 5, 6). |
| R6. Staff UX | One wording: "From Zoho" / "Open in Zoho", renamed everywhere in PR 4 and recorded in the staff design standard; `ConflictCard` and `CatalogueChanges` move into the kit; task-to-system map per role (2.6); loading, empty and error states for "Open in Zoho" (3.2). |
| R7. Gallery print sale | Extends the existing "Record a sale made outside the shop" dialog; explains why it creates a shop order with a new `gallery` channel value (schema and reporting change listed in PR 4); invoice, VAT, terminal reconciliation and no-client cases (2.3). |
| R8. Base price and floor | `LAX_Price_Floor` read-only and visible only to Print manager and Administrator; validation rule at entry; who may change the price; no LAX review for a change while live (1.3, 3.1, 9.1). |
| R9. Security | Dedicated least-privilege integration profile; Administrator edits of `LAX_*` logged with who and alerted; clearance tied to the cleared value; scope-health check before PR 2 (1.2, 3.1, 6). |
| R10. Smaller gaps | `Total_Edition` labelled "as applied by LAX"; `Print_Sold` usage stated; PR 6 moved to `docs/design/id-conventions-outside-catalogue.md`. **Clock change: no change needed.** The nightly job runs at 02:30 Europe/London (`zoho-artwork-sync.job.ts:10-11`); the London spring change skips 01:00–02:00 and the autumn change repeats it, so 02:30 occurs exactly once on both nights (noted in 2.5). |

## Final recheck
Verdict: CHANGES RECOMMENDED

Rechecked on 2026-11-23: `docs/design/zoho-catalogue-master.md` at `dc81da5b` (branch
`docs/zoho-catalogue-master`, which already merges `origin/main` at `f9b2e8ed`) against `origin/main`
at `f9b2e8ed`. The PR branch was not changed.

The revision resolves the substance of B1 to B6 and most of B7, and it applies the owner's decisions
of 2026-11-22 as given. Four things are still wrong or contradict another part of the doc. None of
them reopens a decision. Each one is a small doc fix, and the fixes should land before the design is
approved, because the test plan and the PR plan build on the parts affected.

### Remaining issues

**F1. The worked apportionment example contradicts its own rule and totals (section 1.3).** The
sequence given for 10 / 10 / 4 is `C, A, L, C, A, C, A, C, A, C, A, L, C, A, C, A, C, A, C, A, C, A, L, C`.
That sequence has only three `L`s and eleven `C`s in 24 prints, and it gives 5/4/1 after ten prints,
while the text says 4/4/2 and ends at 10/10/4. The largest-shortfall rule as specified (shortfall =
part × n − sum × given, exact integers, ties collector → artist → LAX) gives
`C A L C A C A C A L C A C A L C A C A C A L C A`. Its running totals after 1, 2, 3, 5, 10 and 24 prints
are 1/0/0, 1/1/0, 1/1/1, 2/2/1, 4/4/2 and 10/10/4, which match the doc, and its largest gap is 2/3 of a
print, which also matches. So the stated totals and bound are right and only the listed sequence is
wrong. Test plan item 1 says "10 / 10 / 4 reproduces the sequence and totals in 1.3", so as written that
test cannot pass. Replace the sequence. (I also checked the "within one print" claim by brute force for
every ratio with parts 0 to 25 and n up to 200. The worst gap was 14/17, at 1 / 25 / 25, so the bound
holds.)

**F2. B7 still has a gap: the outbound group mirror stays live through apply, verify and canary
(sections 4.3 and 4.4).** The group mirror overwrites `Total_Edition_Quantity`, the three allocations,
`Edition_Type` and `Linked_Original_Artwork` from LAX whenever Zoho differs ("LAX overwrites it on the
next event", `docs/integrations/zoho.md` line 387). It writes edition-row counts for open runs too
(`drizzle-print-group-facts.reader.ts:52-84`, `plan-print-group.ts:37-38`). It fires on
`shop.editions.allocated` and `shop.artwork.updated`, and those keep firing during the cut-over because
sales continue. The doc moves the `group` trigger to `dry_run` only at step 11 (4.4: "switched to
`dry_run` at the flip (shadow, 4.3 step 11)"). That leaves four problems:
- After step 5, the next group event on a converted open run writes counts back into the fields that
  `matched_open_convert` blanked. That breaks rule 6, and step 6 ("must show only `matched`") can fail
  for reasons that have nothing to do with the apply. If Zoho applies validation rules to API writes,
  the open-run rule created in step 1 refuses those writes instead, and the mirror dead-letters them.
  Either way the result is noise during the cut-over.
- In the canary (step 9), staff edits in Zoho to runs on the allow-list are overwritten by the live
  mirror on the next sale or listing update.
- Step 7 lifts the Zoho freeze for every run, because field permissions cannot be set per record. Step
  9 says "Runs not on the list stay under the freeze", which contradicts step 7. Edits to runs that are
  not on the list are neither applied nor protected during the canary week.
- The rollback "between step 5 and step 9" relies on "the next outbound mirror run" to reverse the open
  conversion. That assumes the mirror is live, which is the source of the first problem.

Fix: put the `group` trigger into `dry_run` (shadow) at the step 3 freeze, not at step 11. Say what
happens to Zoho edits on runs that are not on the allow-list between steps 7 and 10. One option: they
stay `Waiting for LAX`, the inbound pass reports them in `dry_run`, and they are applied at step 10.
Another option is to keep step 7 until step 10. Make the step 5–9 rollback an explicit re-mirror (or
the revert script in `--apply`), not "the next mirror run". Add a sandbox check of whether Zoho
validation rules fire on API writes, since several steps depend on it.

**F3. `Print_Products.Print_Sold` is described out of date (sections 1.3 and 6).** On `main` since
#1588 (`f9b2e8ed`, already merged into the PR branch), `Print_Products.Print_Sold` is a **checkbox**,
ticked while any print of the main run is sold. Only `Edition_Ledgers.Print_Sold` holds the count
(`plan-order.ts`, `groupSold`; `zoho.md` lines 399 and 429). The design still says the run's
`Print_Sold` is "the run's total sold; Zoho reports use it for totals … Both are written in the same
pass from the same count", and the section 6 checklist says "Confirm `Print_Sold` is a number on
`Print_Products` and `Edition_Ledgers`". The R10 answer ("`Print_Sold` usage stated") is therefore now
wrong. Fix: describe the run's field as the sold checkbox, point totals at `Edition_Ledgers.Print_Sold`,
correct the checklist, and say whether companion runs (which now get their own `Print_Products` record
and ledger) get the checkbox. Today #1588 ticks it only for the main run.

**F4. `LAX_Run_Ref` is an identity code derived from fields that can still change (sections 1.3, 1.4,
3.1, 6).** `LAX_Run_Ref` = `<Print_Group_ID>-<SIZE>-<PAPER>`. It is unique, and a Zoho change to it is
"never applied" (3.1). The companion ledger is keyed on it (`run:{LAX_Run_Ref}`), and the migration
matches companions on it. But `Print_Size` and `Print_Paper` are only locked once a run has
authorised editions (a hold), and section 6 has no validation rule for them. A size or paper change
before that point would make LAX either rewrite an identity code and a mirror key, leaving the old
ledger orphaned, or keep a reference that no longer describes the run. Fix: pick one rule and state it.
Either fix `LAX_Run_Ref` when it is first written and never re-derive it, or lock `Print_Size` and
`Print_Paper` with a validation rule once `LAX_Run_Ref` is filled (the fix is a new companion run, as
3.1 already says for runs with editions). Also add it to the test plan.

### Nits (not blocking)

- Rule numbering now collides. The design's new rules 6 to 8 share numbers with the owners' convention
  rules, and 9.9 ("Rule 6 says at print fulfilment") and 10.2 ("To match rule 6") now read as the
  design's rule 6 ("one field, one meaning"). Write "owners' rule 6" in both places.
- `OpenSplit` is cited as `edition-run.ts:27` in 4.2 and as `:28` in 10.2. The type is on line 28;
  line 27 is its doc comment.
- Section 6 limits the integration profile to "write only the `LAX_*` fields, identity codes, …". But
  the apply step writes Zoho-owned fields (`matched_fill`: `Run_Role`, `Print_Size`, `Base_Price`, …),
  creates `lax_only` `Print_Products` records including `Main_Print_Run`, and LAX writes
  `Artists.Artist_Code1`. Either grant those rights for the cut-over and remove them afterwards, or
  list them.
- `shop_artwork` also has a listing-level `print_frame` column (`shop-commerce.ts:351`). The SKU's
  frame falls back to it when no framing option was sold (`frameCodeOf`, `plan-order.ts:66-76`).
  Section 1.7 and the migration do not say how it maps to `Frames_Offered`.

### Blocking findings: status

| Finding | Status |
| --- | --- |
| B1 | Resolved. One physical spec per run (rule 8). Single `Print_Size` / `Print_Paper`, one `Base_Price`, `Frames_Offered` multi-select. Companion runs have their own record, ledger and SKUs. Consistent across 1.3, 1.5, 1.7, 2.2, 3.1, 4.1, 6, 7 and 9. The migration needs no choice, because the listing columns are single (`shop-commerce.ts:346-351`, confirmed). |
| B2 | Resolved. Separate `Open_Ratio_*` fields. Numbered fields are numbered-only (rule 6, layout and validation rules). `matched_open_convert` with 70/30 → 0/70/30. Old-meaning reports are listed. F2 is the one way the old mirror could undo this during the cut-over. |
| B3 | Resolved in substance: cumulative largest shortfall, never taken back, ties collector → artist → LAX, a ratio change starts a new period, `Held_For_Collector` on the ledger, unsold held prints transfer to `COL` on the original's sale and sold ones stay `LAX`. All consistent in 1.3, 1.4, 1.5, 4.4, 7, 8, 9.8 and 10.2. The worked sequence is wrong (F1). |
| B4 | Resolved. LAX owns the consignor. `LAX_Consignor` is read-only. `Proposed_Consignor` is only a suggestion and is hidden once `LAX_Consignor` is filled. The consignor hold is removed. Consistent in 1.2, 2.4, 2.6, 5, 6 and 8. |
| B5 | Resolved. Rule 7, `LAX_*` limit fields, entry validation rules (function-based ones to be confirmed in the sandbox), `LAX_Sync_State` and a multi-line `LAX_Sync_Issue`, several reasons per record, `waits_for` with a LAX-side re-check and the 15-minute safety net, dependants re-queued, and a separate `HoldCard` built from kit parts that exist (`Notice`, `IssueList`, `RelativeTime`, `AttentionList`, `CopyButton`, `StaffButtonLink` are all in `packages/staff-ui`). |
| B6 | Resolved. No raise after `LAX_First_Sale`: a validation rule refuses it, and a hold is the backstop. A raise before the first sale creates the extra prints. Consistent in 1.3, 2.2, 3.1, 6, 7 and 8. |
| B7 | Mostly resolved: freeze → final dry run → apply → verify → canary allow-list → live → shadow → retire, with rollback per stage and a tested revert script. Still open: F2. |

### Owner decisions of 2026-11-22: applied as given

One physical spec per run, with companion runs: yes. Separate `Open_Ratio_*` fields: yes. Cumulative
largest-shortfall apportionment with ties collector → artist → LAX: yes (rule and totals right, example
sequence wrong, F1). Unsold held-for-collector prints transfer to the collector when the original sells,
and sold ones stay LAX's: yes. `Edition_Ledgers.Held_For_Collector`: yes. LAX owns the consignor: yes. No
growth of a numbered edition after its first sale: yes. Migration freeze, canary and rollback: yes, with
the ordering gap in F2.

### Code claims rechecked on `origin/main` `f9b2e8ed`

Confirmed: `shop_artwork` single `print_size` / `print_paper` / `print_price_pence`
(`shop-commerce.ts:346-351`); `framingOptionId` (`:802`, `:1071`); `shop_sales_channel` `shop` / `art`
(`:38`), which also sits on `shop_order` (`:898`), so a `gallery` value is an order channel as 2.3 needs;
`CompanionRun` (`edition-run.ts:51`); `OpenSplit` (`:28`) and its check (`:191-196`); `Math.round` artist
share (`:271`); `LAX_STANDARD_ALLOCATION` (`:63`); `printLabel` (`:362`); the consignor sentence
(`consignor-agreement.ts:8-9`); `ConflictCard` "Needs a decision" (`conflict-card.client.tsx:43-58`);
`ZohoDeliveryMode` with `canary` (`zoho-crm-config.ts:28`); unique `zoho_product_id`
(`artwork-register.ts:69`); the notice key's minute fallback (`zoho-artwork-notice.ts:24-30`); the rate
limit only on `/webhooks/zoho/qc` (`app.ts:209`); `30 2 * * *` Europe/London
(`zoho-artwork-sync.job.ts:10-11`); `X-API-CREDITS-REMAINING` (`zoho-crm-gateway.ts:338`);
`zoho-scope-health.ts` exists; `catalogueStatus: "zoho"` (`field-ownership.ts:17`); "From Zoho"
(`zoho-owned-details.tsx:18`, `sourced-field.tsx:6`); "Open in Zoho" (`sold-while-live.ts:77`);
`WhereItIs` in the kit; the group mirror's count fields (`drizzle-print-group-facts.reader.ts:52-84`).
Out of date: `Print_Products.Print_Sold` (F3). The "five" "Edit in Zoho" buttons: four buttons or menu
items in `apps/shop-admin` plus two lock-message labels in `lock-messages.ts:49-50`. PR 4 should rename
all of them.

## Changes after final recheck

Pushed to `docs/zoho-catalogue-master` as `deaee2ce` (after merging `origin/main`). Docs only; no owner
decision changed.

- **F1.** The 10 / 10 / 4 example in 1.3 now lists the largest-shortfall sequence
  `C A L C A C A C A L C A C A L C A C A C A L C A` (four `L`, ten `C`, ten `A`), recomputed with
  the exact-integer rule and ties collector → artist → LAX. The stated running totals (1/0/0, 1/1/0,
  1/1/1, 2/2/1, 4/4/2, 10/10/4) and the two-thirds bound are unchanged, so test plan item 1 can pass.
- **F2.** 4.3 step 3 now puts the outbound `group` trigger into `dry_run` (shadow) at the freeze; it
  stays there through apply, verify, canary and the shadow period (step 11 and 4.4 updated). The order
  mirror stays live. Steps 7 to 10 say what happens to edits on runs off the allow-list: they stay
  `Waiting for LAX`, are reported as `dry_run` outcomes, are neither applied nor overwritten, and are
  applied at step 10 (the contradictory "stay under the freeze" sentence is gone). The step 5–9
  rollback is now an explicit one-off full re-mirror (replay of the `group` trigger, shipped with the
  revert script, `--dry-run` first) with a check against the pre-apply values, not "the next mirror
  run". Section 6 adds a sandbox check of whether validation rules fire on API writes, and what the
  revert does if they do. Integration and sandbox tests cover the shadow, off-list edits and the
  re-mirror.
- **F3.** `Print_Products.Print_Sold` is described as on `main` since #1588: a checkbox ticked while
  any print of the run is sold; totals come from `Edition_Ledgers.Print_Sold`. Companion runs get
  their own checkbox from their own count (PR 3); today only the main run is ticked. The section 6
  checklist now says checkbox on `Print_Products`, number on `Edition_Ledgers`.
- **F4.** `LAX_Run_Ref` is written once on first import and never re-derived, and `Print_Size` /
  `Print_Paper` are locked once it is filled (function-based validation rule in section 6, hold as
  backstop in 3.1; another size or paper is a new companion run). Rows 1.3 updated; unit tests cover
  the lock and that the reference and `run:{LAX_Run_Ref}` ledger key never move.
- **Nits taken:** "owners' rule 6" in 9.9 and 10.2; `OpenSplit` cited as `edition-run.ts:28`. The
  integration-profile and `print_frame` nits are left for the PR author.
