# Zoho CRM as catalogue master: originals, prints and editions, Bid items

Status: design, not built. Owner decision of 2026-11-19; open-edition collector share decided
2026-11-22 (question 9.8, closed). Revised on 2026-11-22 after an independent review, with the owner's
decisions on its blocking findings: one print edition is one physical specification (1.3), open
editions have their own ratio fields (1.3), open-edition batches are apportioned cumulatively (1.3),
LAX owns the consignor (1.2), edits are validated at entry and holds are designed in full (3), a
numbered edition cannot be enlarged after its first sale (3.1), and the migration freezes, canaries
and can be rolled back (4.3). No product code changes with this note.

Related: [Zoho CRM integration](../integrations/zoho.md), [stock location](stock-location.md),
[creating a Bid lot from a register entry](../integrations/artwork-register-bid-lot-from-entry.md),
[staff design standard](staff-design-standard.md).

## The decision

Zoho CRM is the master for **what an item is**:

- **Originals** (Zoho `Products`): already the case today.
- **Prints and editions**: print groups (`Print_Products`), the SKUs a group may be sold as, and the
  edition size and split.
- **Bid items that are not artworks**: watches, jewellery and objects (Zoho `Products`, by item type).

LAX owns **what happens to an item**: where it is offered (Bid, lax.art, LAX Shop, private sale),
whether it sold, stock and edition numbers, physical location, orders and fulfilment. LAX writes that
to Zoho in `LAX_*` fields, which Zoho field permissions make read-only for staff.

Rules that follow from it:

1. **One owner per field.** Every field has exactly one system that may change it. The other system
   shows a copy and offers no way to edit it.
2. **Status is the one guarded shared field** on `Products`. It keeps the existing compare-and-set
   (`ZohoStatusSync`, `decideStatusWrite`) and its conflicts. No new shared field is introduced. It is
   the one exception to rule 1, and `LAX_Listing` already carries the same facts, so a later phase
   retires it (open question 9.11).
3. **Edition numbers are allocated only by LAX.** Zoho never numbers a print; it sees counts and the
   numbers LAX allocated.
4. **Gallery print sales are recorded in LAX Admin**, not in Zoho. (Gallery sales of originals stay
   as they are: Zoho `Status` = `Sold`, recorded by LAX as sold in the gallery.)
5. **Identity codes are issued by LAX** (stock code, print group code, SKU) in the shapes of the
   owners' locked ID conventions (section 10). LAX issues numbers; Zoho never does. Zoho shows them
   locked. LAX also owns the artist-code and collection-code registries the codes are built from
   (10.2).
6. **One field, one meaning, one unit.** A field holds either a plan or an actual, never both, and
   never different units for different item kinds. Where the meaning differs (a numbered plan and an
   open ratio), there are separate fields.
7. **Validate at entry; hold only as a backstop.** LAX writes the limits it knows (numbers allocated,
   first sale, price floor) to read-only Zoho fields, and Zoho validation rules refuse a bad edit when
   staff save. The asynchronous hold (section 3) remains for what Zoho cannot check and for edits that
   reach LAX another way.
8. **A print edition is one physical specification**: one size, one paper, one price. Frames are a
   choice per order. Another size or paper of the same image is a separate companion run with its own
   record.

This settles the "Owner decision pending: which system is master for prints" note in
[zoho.md](../integrations/zoho.md#print-orders-to-zoho-outbound). Today LAX makes print groups and SKUs
from LAX Shop listings and pushes them to Zoho; this design reverses the direction for the catalogue
fields and keeps LAX's counters and order mirror as they are.

## 1. Field ownership matrix

Legend: **Z** Zoho owns (staff edit in Zoho; LAX copies, read-only in LAX). **L** LAX owns (LAX writes;
read-only in Zoho for every profile except the integration user). **G** guarded shared field
(compare-and-set). **NEW** a field that does not exist in Zoho today and must be created by a Zoho
admin (LAX never creates Zoho fields). Field API names are taken from the code; where the code does
not name the field, the name is marked *(confirm)* and must be checked in the org's field list.

### 1.1 `Products`: originals (existing, unchanged in substance)

| Zoho field | Owner | LAX copy / source | Notes |
| --- | --- | --- | --- |
| `Product_Name` | Z | `artwork_register.title` | Copied to lax.art listing / Bid lot via the catalogue-change flow (`CATALOGUE_FIELDS`). |
| `Artist` (lookup to `Artists`: `Name`, `Artist_Code1`, `Artist_Code2`) | Z | `artist_zoho_id`, `artist_name`, `artist_code` | Required for an original (`missing_artist`). Builds the `ART` segment of the stock code, so it is fixed once the code is issued: a Zoho validation rule refuses a change when `Reference_Stock_Code` is not blank, and a change that still arrives is a hold (3.1). |
| `Medium` | Z | `medium` | |
| `Dimensions` | Z | `dimensions` | |
| `Year` | Z | `year` | |
| `Unit_Price` | Z | `zoho_price` | Reference price shown beside LAX's offer price; never copied into an offer. |
| Record image and attachments | Z | `image_refs`, `image_sources` | Existing image sync. |
| `Collection_Code` | Z (values from the LAX registry) | collection part of the stock code | **NEW** picklist; values are the LAX collection registry's codes (10.2), so an unknown value cannot be entered. Read when LAX issues the stock code. Fixed once the code is issued: it must equal the collection segment of the issued code (`LAX-ORI-MP-GAC-24-0001` → `GAC`). The field is new, so it is blank on every existing original: blank there means not filled in yet (never a hold), and the backfill from blank to the segment is allowed. A validation rule refuses any other value when `Reference_Stock_Code` is not blank, and one that still arrives is a hold. |
| `Reference_Stock_Code` | L | `stock_code` | LAX issues `LAX-ORI-<ART>-<COL>-<YY>-<####>` when Zoho's is blank (owners' rule 3); staff leave it blank and Zoho shows it locked. A code typed in Zoho before the switch is read as legacy; a typed code on a new Product after it is a hold. A Zoho edit is the existing stock-code conflict. If the write-back fails, the register row already exists (unique `zoho_product_id`, `packages/db/src/schema/artwork-register.ts:69`): the next pass sees the row, retries the write-back and never reads the blank Zoho code as a new intake. Until the code is in Zoho, `LAX_Sync_State` reads `Waiting for LAX`, so staff printing a frame-back label know to wait. |
| `Status` | **G** | `catalogue_status`, `catalogue_status_written` | Existing compare-and-set and "Zoho Status" conflict. Staff set `Sold` for a gallery sale of an original. |
| `LAX_Listing`, `LAX_Listing_Detail`, `LAX_Listing_Link`, `LAX_Listing_Updated` | L | computed from register, lots, lax.art | Existing. |
| `LAX_Location` | L | `artwork_location_move` (latest) | Existing. |
| `Item_Type` | Z | new register column `item_type` | **NEW** picklist: `Artwork`, `Watch`, `Jewellery`, `Object`. Backfilled to `Artwork` in Zoho before any non-art item is entered. Drives layout rules inside the one `Products` layout (section 6): a picklist value cannot switch Zoho layouts, so there is one layout and the category sections are shown by `Item_Type`. |
| `LAX_Sync_State` | L | from the sync outcome and open holds (section 3) | **NEW** picklist: `Waiting for LAX` (a change is saved in Zoho and LAX has not yet taken it), `Applied`, `Held`. |
| `LAX_Sync_Issue` | L | from hold reasons (section 3) | **NEW** multi-line. Every open hold reason on the record, one per line, each with what to change; empty when all is applied. |

### 1.2 `Products`: Bid items (watches, jewellery, objects)

Same module as originals, so the inbound sync, Status compare-and-set, `LAX_Listing`, `LAX_Location`
and images are reused unchanged. Per-category fields are in section 5.

| Zoho field | Owner | LAX copy | Notes |
| --- | --- | --- | --- |
| `Product_Name`, `Year`, `Dimensions`, `Unit_Price`, images | Z | as originals | `Medium` is not reused for objects: reports and the lot prefill would mix two meanings. |
| `Materials` | Z | `category_details.materials` | **NEW** text. What a watch, jewel or object is made of. |
| `Item_Type` | Z | `item_type` | **NEW** (above). |
| `Maker` | Z | `maker` | **NEW** text. Brand, house or designer. Replaces `Artist` for non-art; `Artist` stays empty. |
| `Maker_Code` | Z (values from the LAX registry) | used in the stock code | **NEW** picklist of the LAX maker registry's codes (2 to 4 capitals or digits), optional; LAX uses `GEN` when empty. |
| Category fields (section 5) | Z | `category_details` (jsonb) | **NEW**, per layout. |
| `Condition_Summary` | Z | `condition_summary` | **NEW** multi-line. Full condition reports stay on the lot in LAX. |
| `Provenance` | Z | `provenance` | **NEW** multi-line. |
| `Restricted_Material` | Z | blocks offering | **NEW** picklist: `None`, `Ivory`, `Tortoiseshell`, `Other CITES`, `Unknown`. Anything but `None` blocks "Offer at auction" until an Administrator clears it in LAX (question 9.7; the decision is LAX's, the fact is Zoho's). A clearance records the value it cleared; if Zoho later changes the value, the clearance lapses and the item is held again. |
| `LAX_Consignor` | L | the consignor on the LAX consignor agreement | **NEW** read-only text: the client's name and LAX client reference. LAX owns the consignor because it holds the agreement ("Each original in the register names its consignor … changed only with a reason", `packages/artwork-register-contracts/src/consignor-agreement.ts:8-9`); the terms (lowest price, commission) stay there too. Written when the agreement is attached and on every change. |
| `Proposed_Consignor` | Z | read only as a suggestion | **NEW** optional lookup to `Contacts` *(confirm name)*. Lets intake staff note who brought the item before the agreement exists. It is only a proposal: LAX shows it when staff attach the agreement and the person attaching confirms or replaces it. LAX never writes it; once `LAX_Consignor` is filled a layout rule hides it and LAX ignores it. A mismatch is not a hold. |
| `Reference_Stock_Code` | L | `stock_code` | Issued by LAX as `LAX-OBJ-{CAT}-{MAKER}-{YY}-{NNNN}`, e.g. `LAX-OBJ-WAT-GEN-26-0001` (`CAT` = `WAT`, `JWL`, `OBJ`). Fits the existing `STOCK_CODE_PATTERN` shape with a new `OBJ` kind segment. **A new convention, approved by the owner on 2026-11-23** (10.3). |
| `Status` | **G** | as originals | Same compare-and-set. |
| `LAX_Listing*`, `LAX_Location`, `LAX_Sync_Issue` | L | as originals | `LAX_Listing` places for objects: Not offered, Draft lot in LAX Bid, In a LAX Bid sale, In a private sale, Sold in LAX Bid, Sold privately, Sold in the gallery, Withdrawn. |
| `LAX_Estimate` | L | the open lot's estimate | **NEW** text (255), e.g. "£2,000–3,000 (sale 14 Dec)". Read-only visibility for Zoho users; empty when not in a sale. |
| `LAX_Sync_State` | L | as originals | **NEW** (1.1). |

The Bid fields (this table and section 5) are visible only to the Bid profiles; `Serial_Number` is
hidden from every profile except Bid specialists and Administrator, not only left unpublished.

### 1.3 `Print_Products`: print runs

One record per print run of an original. A run is **one physical specification**: one size, one
paper, one price (owner decision 2026-11-22). Frames are the only per-order choice. The first run of an
original is its **main** run (the print group); another size or paper of the same image is a
**companion** run, which LAX already models (`CompanionRun`, `packages/shop-domain/src/edition-run.ts:51`)
and which gets its own `Print_Products` record linked to the main one. There are no multi-size
editions and no per-variant prices. Today LAX creates the main-run record and does not mirror
companions; after the flip staff create both in Zoho.

| Zoho field | Owner after flip | Owner today | LAX copy | Notes |
| --- | --- | --- | --- | --- |
| Record name (`Name` *(confirm)*) | Z | Zoho (not filled by LAX) | register `title` of the `LAX-PRT` row | Copied to the LAX Shop prints listing title. |
| `Linked_Original_Artwork` | Z | L | `source_original_id` | Must point at a Product already in the register as an original. Fixed once the run has a register row (changing it is a hold, section 3; Zoho validation rule once `Print_Group_ID` or `LAX_Run_Ref` is filled). |
| `Run_Role` | Z | — | listing role (`main` / `companion`) | **NEW** picklist: `Main` (default), `Companion`. Fixed once the run has a register row. |
| `Main_Print_Run` | Z | — | `main_run_artwork_id` | **NEW** lookup to `Print_Products`, required when `Run_Role` = `Companion`, hidden otherwise. Must be the main run of the same original. |
| `Edition_Type` (`Numbered` / `Open`) | Z | L | `shop_artwork.run_kind` (`limited` / `open`) | Fixed after the first print is sold (validation rule on `LAX_First_Sale`, hold as backstop). |
| `Total_Edition_Quantity` | Z | L | `run_size` | **`Numbered` only**: the planned run size, shown and required only when `Edition_Type` = `Numbered` (layout rule), blank for `Open`. May be lowered, never below `LAX_Highest_Number_Allocated`. May be raised **only before the first sale** (`LAX_First_Sale` blank); a raise creates the extra numbered prints in LAX. After the first sale it cannot be enlarged (3.1). |
| `Collector_Allocation` | Z | L | `alloc_buyer` | **`Numbered` only**: the planned count for the original's buyer (collector, SKU `COL`). Not below `LAX_Allocated_COL`. |
| `Artist_Allocation` | Z | L | `alloc_artist` | **`Numbered` only**: the planned count for the artist (`ART`). Not below `LAX_Allocated_ART`. |
| `LAX_Allocation` | Z | L | `alloc_lax` | **`Numbered` only**: the planned count for LAX (`LAX`). Not below `LAX_Allocated_LAX`. A Zoho validation rule keeps the three equal to the total. |
| `Open_Ratio_Collector`, `Open_Ratio_Artist`, `Open_Ratio_LAX` | Z | — (Shop Admin split) | the run's open ratio, as three whole-number parts | **NEW** whole numbers, shown and required only when `Edition_Type` = `Open`, default **10 collector / 10 artist / 4 LAX**. Not negative; sum above 0. They divide the run's prints (below); they are not counts. |
| `Print_Size` | Z | — | `print_size` | **NEW** single-select picklist: `A4`, `A3`, `A2`, `A1` (`PRINT_SIZE_CODES`). One value, matching the single `print_size` column on `shop_artwork` (`packages/db/src/schema/shop-commerce.ts:346-351`). Fixed once `LAX_Run_Ref` is filled (validation rule, hold as backstop), because the reference is built from it. |
| `Print_Paper` | Z | — | `print_paper` | **NEW** single-select picklist: `COT`, `BAR`, `HAH`, `MUN` (`PRINT_PAPER_CODES`), shown with their names. One value. Fixed once `LAX_Run_Ref` is filled, as `Print_Size`. |
| `Frames_Offered` | Z | — | allowed frame options | **NEW** multi-select: `UNF`, `FRB`, `FRW`, `FRN` (`PRINT_FRAME_CODES`). The buyer chooses one at checkout, as today (`framingOptionId` per order line, `shop-commerce.ts:802`, `:1071`). Frame prices stay in LAX (framing options). |
| `Base_Price` | Z | — | `print_price_pence` | **NEW** currency. The one unframed price of a print of this run (question 9.1). Not below `LAX_Price_Floor` (validation rule). Editable only by the Print manager and Administrator profiles (3.1). |
| `Proofs_AP`, `Proofs_PP`, `Proofs_HC`, `Proofs_BAT` | Z | — | `proofs_kept_*` | **NEW** numbers, optional, main run only. How many proofs exist outside the run. |
| `Print_Group_ID` | L | L | register `stock_code` (`LAX-PRT-…`) | Main run only. LAX derives it from the original's stock code (`printCodeForOriginal`) and writes it back on first import; staff leave it blank. Unique. |
| `LAX_Run_Ref` | L | — | derived once | **NEW**, unique. `<Print_Group_ID>-<SIZE>-<PAPER>`, e.g. `LAX-PRT-MP-GAC-26-0037-A2-COT`, for main and companion runs alike. No new number is issued; it is the SKU without frame and holder, so it is unique because two runs of one original may not share a size and paper (3.1). **Built only from fields that are fixed once it is issued:** LAX writes it once, on the run's first import, and never re-derives it; from that point `Print_Size` and `Print_Paper` are locked (a function-based validation rule refuses a change once `LAX_Run_Ref` is filled, section 6, and a change that still arrives is a hold, 3.1), and `Print_Group_ID` and the original link are already fixed. So the reference always describes the run and the companion ledger key `run:{LAX_Run_Ref}` never moves. Another size or paper is a new run (companion). Owner confirmation in question 9.12. |
| `Print_Sold` | L | L | order mirror | Unchanged from `main` (#1588): a **checkbox**, ticked while any print of the run is sold (on paid, unreleased orders) and cleared when refunds bring the count back to 0 (`groupSold`, `plan-order.ts`; `docs/integrations/zoho.md`). It holds no count: Zoho reports take totals from `Edition_Ledgers.Print_Sold` (a number) and the split by holder from the same ledger (1.4). Both are written in the same pass from the same count. Today only the main run is ticked; with companion runs getting their own `Print_Products` record and ledger (1.4), the order mirror ticks each run's own checkbox from that run's count, keyed on `Print_Group_ID` (main) or `LAX_Run_Ref` (companion) (PR 3). |
| `LAX_Listing`, `LAX_Listing_Link`, `LAX_Listing_Updated` | L | — | Shop listing state | **NEW** on this module: Not offered, Draft in LAX Shop, On LAX Shop, Sold out, Withdrawn. |
| `LAX_Stock_Available` | L | — | editions authorised, unsold, unreserved | **NEW** number. Includes prints held for the collector, which LAX may sell while held (below). |
| `LAX_First_Sale` | L | — | first paid order of the run | **NEW** date. Blank until the first print is sold. Validation rules read it (3.1). |
| `LAX_Highest_Number_Allocated` | L | — | highest edition number reserved or sold | **NEW** number, `Numbered` only. |
| `LAX_Allocated_COL`, `LAX_Allocated_ART`, `LAX_Allocated_LAX` | L | — | prints of each holder already reserved or sold | **NEW** numbers, `Numbered` only. The floors for the three allocations. |
| `LAX_Price_Floor` | L | — | `print_price_floor_pence` | **NEW** currency, visible only to the Print manager and Administrator profiles (it is an artist agreement term). |
| `LAX_Sync_State`, `LAX_Sync_Issue` | L | — | sync outcome and hold reasons | **NEW** (as 1.1): picklist and multi-line. |

**Plan and actuals: one owner per fact, one meaning per field.** `Total_Edition_Quantity` and the three
`*_Allocation` fields are the **plan for a numbered run**, as counts, and nothing else. An open run
uses the three `Open_Ratio_*` fields, which are ratio parts, and leaves the numbered fields blank. Both
are Zoho-owned after the switch (before it, see the transitional rule below). What actually happened
per holder is the **actuals** in `Edition_Ledgers` (1.4), counted by LAX from its own edition rows per
bucket and LAX-owned. The `LAX_Allocated_*`, `LAX_Highest_Number_Allocated` and `LAX_First_Sale` fields
are LAX's facts copied to Zoho so validation rules can use them (rule 7). No field is both a plan and an
actual, and no fact has two owners. This also changes the meaning of today's mirrored fields, which
LAX writes as counts of edition rows for open runs too (`drizzle-print-group-facts.reader.ts:52-84`):
the migration converts open groups explicitly (4.2), and Zoho reports or views that read these fields
on open groups are listed in the dry-run report for the Zoho admin to repoint at `Edition_Ledgers`.

**Open editions: the collector share** (owner decision 2026-11-22, question 9.8). An open edition
**does** give the original's buyer (collector, `COL`) a share. The default ratio is **10 collector / 10
artist / 4 LAX**, the same as the LAX standard limited run, editable per run in `Open_Ratio_*`. In LAX:

- **Prints are apportioned cumulatively, not batch by batch** (owner decision 2026-11-22). LAX keeps a
  running total per holder for the run. Each new print goes, one at a time, to the holder with the
  **largest shortfall**: share × n − prints already given, where n is the run's running total
  including this print and share is the holder's part over the sum of the parts. Ties go in a fixed
  order: **collector, then artist, then LAX**. A print, once given, is never taken back. A batch of k
  prints is k such steps, so the totals follow the ratio whatever the batch sizes: at every point each
  holder's running total is less than one print away from its exact share (the unit test asserts this
  over a grid of ratios; at 10 / 10 / 4 the largest gap is two thirds of a print).
- Example at 10 / 10 / 4, prints 1 to 24 in any batches: C, A, L, C, A, C, A, C, A, L, C, A, C, A, L,
  C, A, C, A, C, A, L, C, A (four `L`, ten `C`, ten `A`). Running totals after 1, 2, 3, 5, 10 and 24 prints: 1/0/0, 1/1/0, 1/1/1,
  2/2/1, 4/4/2, 10/10/4 (collector / artist / LAX). Ten batches of one give the same result as one
  batch of ten.
- The integers are compared exactly (part × n − sum of parts × given), so the same history always
  gives the same holders. Today's open split rounds the artist share with `Math.round`
  (`edition-run.ts:271`); this method replaces it in the collector-share PR, which is specified here.
- **A ratio change** starts a new period: prints made before it keep their holder, and the running
  totals restart from the change, so the new ratio is followed from then on.
- **While the original is not yet sold there is no collector.** Prints that fall to the collector are
  **held for the collector**: LAX holds them, they keep counting towards the collector's running
  total (so the ratio is honoured), and LAX may sell them while held (SKU `LAX`, proceeds to LAX).
  Zoho shows the ones still held in `Edition_Ledgers.Held_For_Collector`, separately from LAX's own
  prints.
- **When the original sells**, every held print **not yet sold** transfers to the collector (`COL`)
  and `Held_For_Collector` drops to 0; held prints **already sold** stay LAX's. From then on the
  collector's prints are `COL` as they are made. LAX Admin shows "Held for the collector" on the
  print until then and "Transferred to the collector" after.

The apportionment and the held-for-collector rule live in LAX and do not care where the ratio came
from (Shop Admin today, Zoho after the switch).

**Transitional rule: where the split is edited.** Until this design's PR 4 (staff UX, section 8)
ships, the split of a run is edited in LAX Shop Admin. An open-edition collector-share PR is being
built now that adds the three-way split (collector / artist / LAX) to the Shop Admin run form and the
apportionment above; it stores the ratio as three whole-number parts, not percentages (a percentage
cannot hold 10 / 10 / 4 exactly). When PR 4 lands, the same field in the run form turns read-only,
"From Zoho", with **Open in Zoho**; the apportionment and held logic stays in LAX unchanged, because it
only reads the ratio.

Edition facts (numbering on print or certificate, signature, certificate issuer and authority, stamp,
printed and published by: `shop_edition_facts`) stay **L** in v1. They are confirmed by a named person
in LAX, drive the public wording, and carry the certificate authority record; moving them is open
question 9.5. Zoho gets a read-only summary in `LAX_Edition_Facts` (**NEW**, multi-line) if the owner
wants it visible there.

### 1.4 `Edition_Ledgers`: one counter record per run (LAX-owned)

| Zoho field | Owner | Notes |
| --- | --- | --- |
| `LAX_Mirror_Key` (`group:{code}` for a main run, `run:{LAX_Run_Ref}` for a companion) | L | Unique. Companion ledgers are new: today only main runs are counted. |
| `Linked_Print_Product_Group` | L | |
| `Total_Edition` | L | Labelled **"Edition size as applied by LAX"**: the numbered run size LAX is using. It differs from `Total_Edition_Quantity` while a hold is open; blank for an open run. |
| `Assigned_To_Client`, `Assigned_To_Artist`, `Assigned_To_LAX`, `Print_Sold` | L | The **actuals**: prints sold on paid, unreleased orders, by holder, counted by LAX from its edition rows per bucket (`COL`, `ART`, `LAX`). A held-for-collector print that LAX sold while held counts in `Assigned_To_LAX`. Unchanged otherwise. |
| `Held_For_Collector` | L | **NEW** number, open runs only: prints held for the collector and not yet sold (1.3). 0 once the original has sold. |

The whole module becomes read-only (no create, edit or delete) for staff profiles.

### 1.5 `Print_SKUs`: the sellable variants (LAX-written index of a Zoho-defined offer)

The owner made Zoho the master for SKUs. Because a run has one size and one paper, a run has at most
12 SKUs (four frames, three holders), and Zoho defines all of them with two fields:

- **Zoho defines which SKUs may exist**: `Print_Size`, `Print_Paper` and `Frames_Offered` on the run.
  The holder part (`COL`, `ART`, `LAX`) is not a choice: it is whose edition LAX allocated, which is
  LAX's.
- **LAX writes the SKU record** the first time a SKU is sold (as the order mirror does today), only
  when every part is in the run's Zoho-defined offer. A frame outside `Frames_Offered` cannot be
  chosen at checkout or in a gallery sale (section 3).
- The SKU code and format are unchanged and match owners' rule 5: `<PRINTGROUP>-<SIZE>-<PAPER>-<FRAME>-<ALLOC>`,
  e.g. `LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART` (`buildPrintSku`). A companion run's SKUs use its main
  group's ID and its own size and paper, so they never collide with the main run's. `ALLOC` is whose
  print it is: `COL` the original's buyer (collector), `ART` the artist, `LAX` LAX (10.2). No existing
  SKU is renamed or merged.

| Zoho field | Owner | Notes |
| --- | --- | --- |
| `SKU` | L | Unique (existing requirement). |
| `Linked_Print_Product_Group` | L | The run's `Print_Products` record (main or companion). |
| `Size`, `Paper`, `Frame` | L (values constrained by Z) | Size and paper are always the run's `Print_Size` / `Print_Paper`; frame is one of its `Frames_Offered`. |
| `Allocation_Bucket` | L | Who holds the edition sold: `COL`, `ART` or `LAX`, on numbered and open editions alike. A held-for-collector print LAX sold while the original was unsold is `LAX` (1.3). |
| `Edition_Type` | L | Copy of the run's. |

Staff profiles: read only, no create. If the owner later wants staff to create SKU records directly,
see the rejected alternative in section 4.6.

### 1.6 `Framing_Jobs`, `Dispatch_Fulfilments` (unchanged)

These are what happens to an order, so they stay LAX-written exactly as in
[Print orders to Zoho](../integrations/zoho.md#print-orders-to-zoho-outbound), including the
forward-only status rule that leaves Zoho's QC steps and `In Transit` to staff in Zoho. They are not
catalogue records and this design does not touch them.

### 1.7 LAX side: where each copy lives and what staff can edit

| LAX record | Fields copied from Zoho (read-only in LAX) | Fields LAX owns (editable in LAX) |
| --- | --- | --- |
| `artwork_register` (original, print, object) | title, artist / maker, medium, dimensions, year, images, `catalogue_status`, `zoho_price`, `item_type`, category details | stock code, kind, offer state, location, consignor (from the consignor agreement), conflicts and holds |
| `shop_artwork` (lax.art original) | title, artist, medium, dimensions, year, images, via the existing catalogue-change flow | price, description, SEO, publish / withdraw |
| `shop_artwork` (LAX Shop prints listing, one per run) | title, run role and main run link, `run_kind`, `run_size` and `alloc_*` (numbered), open ratio parts (open), `print_size` and `print_paper` (one each), allowed frames, `print_price_pence`, `proofs_kept_*`, `source_original_artwork_id` | description, SEO, `print_price_floor_pence`, edition facts, open-run batches and their apportionment, publish / withdraw |
| `shop_edition` | none | everything: edition number, stock ref, allocation, listing and custody status, storage location |
| `lot` (Bid) | title, maker, category details via prefill and the catalogue-change flow | estimate, reserve, lot number, sale, description, condition report |

## 2. Flows

### 2.1 Intake in Zoho → LAX register → offered

```mermaid
flowchart TD
    A["Staff create a Product in Zoho<br/>Item_Type, catalogue fields, images"] --> V{"Zoho validation rules on save<br/>picklists, locked fields, limits"}
    V -->|refused| A
    V -->|saved| B["Zoho workflow rule<br/>LAX artwork notice<br/>LAX_Sync_State = Waiting for LAX"]
    B --> C["POST /webhooks/zoho/artworks<br/>stored, queued, 202"]
    Q["Incremental check every 15 min<br/>Modified_Time after watermark"] --> D
    N["Nightly full check 02:30"] --> D
    C --> D["Worker reads the Product by COQL<br/>assess and decide outcome"]
    D -->|"skipped: missing title, artist or maker, demo"| S["Outcome row with reason<br/>LAX_Sync_State = Held, LAX_Sync_Issue"]
    D -->|create| E["Register entry, held, Not offered<br/>LAX issues stock code from artist and<br/>Collection_Code (Zoho's code left blank)"]
    E --> F["Reference_Stock_Code written back<br/>LAX_Listing = Not offered, LAX_Sync_State = Applied<br/>retried on the next pass if the write fails"]
    E --> G{"Staff choose in LAX Admin<br/>From Zoho record"}
    G -->|"Offer at auction"| H["Draft lot in LAX Bid<br/>prefilled, linked to the entry"]
    G -->|"Offer on lax.art"| I["Draft lax.art listing"]
    G -->|"Private sale"| J["Private sale"]
    H --> K["Status and LAX_Listing follow the place<br/>compare-and-set for Status"]
    I --> K
    J --> K
    D -->|"update of a Zoho-owned field"| U["Applied to the register<br/>catalogue change raised if a listing or lot copies it"]
    E --> R["Print runs waiting for this original<br/>re-queued (3.3)"]
```

Originals may go to any place. Bid items (`Item_Type` not `Artwork`) offer only "Offer at auction" and
private sale in v1. Prints are never offered from this screen: their run goes to LAX Shop (2.2).

### 2.2 Print run and SKU lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant Z as Zoho staff
    participant ZC as Zoho Print_Products
    participant W as LAX worker
    participant R as Artwork register
    participant S as LAX Shop admin
    participant O as Order mirror

    Z->>ZC: Create run - link original, role (main or companion),<br/>edition type, plan or ratio, one size, one paper, frames, base price
    ZC->>ZC: Validation rules on save (sums, floors, price floor, locked fields)
    ZC->>W: LAX print notice (webhook), 15-min incremental check or nightly check
    W->>W: Validate again: original in register, plan adds up,<br/>codes in allowed sets, size and paper not used by another run
    alt valid
        W->>R: Issue LAX-PRT row (main) or link to it (companion),<br/>keyed to the Print_Products id
        W->>ZC: Write Print_Group_ID, LAX_Run_Ref, LAX_Listing Not offered,<br/>LAX_Sync_State Applied
        W->>ZC: Create Edition_Ledgers for the run
        W->>S: Create or update the prints listing (draft),<br/>Zoho fields read-only
    else invalid
        W->>ZC: LAX_Sync_State Held, LAX_Sync_Issue with every reason,<br/>nothing applied
    end
    S->>S: Staff add description, edition facts, print batches<br/>(open runs apportioned, 1.3), authorise editions, publish
    S-->>ZC: LAX_Listing On LAX Shop, LAX_Stock_Available, LAX_* limits
    Note over S,O: A buyer pays (online, frame chosen at checkout, or gallery sale, 2.3)
    S->>S: LAX reserves the edition number (final at fulfilment, ED ##/TOTAL)
    S->>O: shop.order.paid, shop.edition.sold
    O->>ZC: Print_Sold, LAX_First_Sale, LAX_Allocated_*
    O->>ZC: Print_SKUs upsert (first sale of that SKU),<br/>Edition_Ledgers counters, Framing_Jobs, Dispatch
    Z->>ZC: Later edit, for example a lower Total_Edition_Quantity
    ZC->>ZC: Refused on save if it breaks a limit (a raise after the first sale, below allocated)
    ZC->>W: notice
    W->>S: Applied if allowed, otherwise held (3.1)
```

A numbered run's size may be raised only before its first sale; LAX then creates the extra numbered
prints. After the first sale the size can only be lowered, and never below the highest number
allocated (3.1).

### 2.3 A gallery sale of a print (recorded in LAX Admin)

Gallery print sales extend the existing **Record a sale made outside the shop** dialog in Shop Admin
(`apps/shop-admin/src/components/sales/record-third-party-sale-dialog.client.tsx:26-29`) rather than
adding a second entry point: the dialog gains a first choice, "Sold by LAX in the gallery" or "Sold by
someone else" (today's third-party sale, unchanged). The gallery choice cannot reuse the third-party
sale record, because that records a resale of an edition already sold, while a gallery sale is LAX's
own first sale and needs the order, invoice, edition reservation, fulfilment and order mirror that hang
off a shop order. So it creates a paid shop order with sales channel `gallery`, a new value of
`shop_sales_channel` (today `shop` and `art`, `shop-commerce.ts:38`): a schema change and a reporting
change in PR 4.

```mermaid
flowchart TD
    A["Buyer in the gallery chooses a print"] --> B["Staff open Record a sale made outside the shop<br/>choose Sold by LAX in the gallery"]
    B --> C["Pick the run, then the frame<br/>only frames Zoho offers for the run"]
    C --> D["LAX allocates the next edition number<br/>or staff pick one already in the gallery stock"]
    D --> E["Price defaults to Base_Price plus frame<br/>payment method: card terminal, bank transfer, cash<br/>terminal or transfer reference"]
    E --> F["Buyer: existing client, or none<br/>(walk-in: no client record)"]
    F --> G["Order created, channel gallery, paid<br/>VAT as an online order, invoice issued"]
    G --> H["Edition sold in LAX<br/>stock and LAX_Stock_Available drop"]
    G --> I["Order mirror to Zoho<br/>Print_SKUs, Edition_Ledgers, Print_Sold"]
    G --> J{"Taken today?"}
    J -->|yes| K["Fulfilment: collected"]
    J -->|"no, framed or delivered"| L["Framing job and dispatch<br/>as an online order"]
```

- **Invoice and VAT:** the same invoice and VAT treatment as an online order line; with no client the
  invoice is addressed to "Gallery customer" and can be reissued once a client is added.
- **No client:** the order mirror still writes `Print_SKUs`, `Edition_Ledgers` and `Print_Sold`; no
  Zoho deal or contact is created until a client is attached. Delivery needs a client.
- **Card terminal reconciliation:** the payment method and terminal reference are stored on the
  order; the sales list filters gallery sales by day and method so they can be matched to the
  terminal statement.

Zoho staff never mark a print sold in Zoho. A print run has no `Status`; the Status write-back
already leaves print groups alone (`print_group_not_a_product`).

### 2.4 A Bid item from consignment to sold

```mermaid
flowchart TD
    A["Item received, intake in Zoho<br/>Product, Item_Type = Watch, category fields,<br/>optional Proposed_Consignor, images"] --> C["Inbound sync: register entry, kind object<br/>stock code LAX-OBJ-WAT-…, held"]
    C --> B["Consignor agreement attached in LAX Admin<br/>consignor confirmed (proposal shown), terms,<br/>lowest price, commission"]
    B --> BW["LAX writes LAX_Consignor to Zoho, read-only"]
    BW --> D{"Restricted_Material = None<br/>or cleared for this value?"}
    D -->|no| E["Held in From Zoho queue<br/>LAX_Sync_State Held, LAX_Sync_Issue"]
    D -->|yes| F["Offer at auction: draft lot prefilled<br/>title, maker, category details, images"]
    F --> G["Specialist sets estimate, reserve,<br/>condition report, lot text in LAX Bid"]
    G --> H["Lot attached to a sale and published<br/>Status = In Auction, LAX_Listing, LAX_Estimate"]
    H --> I{"Lot ends"}
    I -->|sold| J["Winner pays, register sold<br/>Status = Sold, LAX_Listing = Sold in LAX Bid"]
    I -->|unsold| K["Returned to inventory<br/>Status = Available, LAX_Listing = Not offered<br/>re-offer or return to consignor"]
    J --> L["Settlement to consignor and collection<br/>in LAX, location moves written to LAX_Location"]
```

"Offer at auction" needs a consignor agreement; without one, the action says "Attach the consignor
agreement first." That is a precondition shown in LAX, not a hold on the Zoho record.

### 2.5 Sync paths, frequency and latency

| Path | Runs | Expected latency | Notes |
| --- | --- | --- | --- |
| Webhook notice (`/webhooks/zoho/artworks`, new `/webhooks/zoho/print-products`) | On each Zoho save | Seconds | Thin notice, the worker re-reads the record. Each route has its own shared secret, is rate-limited, and refuses a `modifiedTime` in the future, as the QC route does (`apps/api/src/app.ts:209`); the artworks route gains both. `modifiedTime` becomes required in both notices, so two saves in the same minute are two keys (`packages/queues/src/zoho-artwork-notice.ts:24-30`). |
| Incremental check | Every 15 minutes | Up to 15 minutes | **NEW.** COQL `Modified_Time > watermark` per module, then the same per-record path. Catches notices Zoho did not deliver (Zoho workflow webhooks are not reliably retried). |
| Nightly full check | 02:30 Europe/London (`zoho-artwork-sync.job.ts:10-11`) | Up to a day | Full sweep and drift count. 02:30 exists on both clock-change nights in London (the spring change skips 01:00 to 02:00, the autumn change repeats it), so no change is needed. |
| LAX-side re-check of holds | On the LAX event the hold waits for (3.3) | Seconds | **NEW.** |
| LAX → Zoho `LAX_*` writes | On the LAX event | Seconds | Echo suppression already holds: `ZOHO_CRM_UPSERT_TRIGGER` defaults to `[]` (`zoho.md`), so LAX's own writes to `Products` and `Print_Products` do not fire Zoho workflow rules; the `LAX print notice` rule fires on staff edits only (its condition excludes the integration user). |

**Zoho API credits.** The gateway already reads `X-API-CREDITS-REMAINING`
(`zoho-crm-gateway.ts:338`) and spaces calls through one shared limiter. Below a credit floor (set in
config, default 20% of the daily allowance) the incremental and nightly passes stop and only notices
are handled. The first full pass is sized against COQL's maximum page size and run at night. Alerts go
to the integration owner on hold count, oldest open hold, drift per night and reconcile lag (time since
the last successful incremental check), not only on the Sync health page.

### 2.6 Who does what, where

| Role | In Zoho | In Shop Admin | In LAX Admin |
| --- | --- | --- | --- |
| Intake specialist | Create Products (originals, Bid items), catalogue fields, images, `Collection_Code`, `Proposed_Consignor`; fix holds | — | From Zoho queue and record: choose where an item is offered; see holds |
| Print manager | Create main and companion runs, edition plan or ratio, size, paper, frames, base price; fix holds | Description, SEO, edition facts, print batches, authorise and publish; price floor | — |
| Gallery staff | Mark a gallery sale of an original `Sold` (`Status`) | Record a gallery print sale (2.3) | Location moves |
| Bid specialist | Bid item fields (category, condition summary, provenance, restricted material) | — | Consignor agreement, lot estimate, reserve, condition report, sale; clear restricted material (Administrator) |
| Administrator | Field permissions, layouts, validation rules | Registry screens, corrections with a reason | Registry screens, hold clearance, sync health |

## 3. Conflict rules and what staff see

### 3.1 Rules

Edits are checked **at entry in Zoho first** (rule 7): picklists limit codes to the LAX lists, field
permissions and layout rules lock identity fields, and validation rules refuse an edit that breaks a
limit LAX has written to the record (the `LAX_*` limit fields of 1.3). Staff see Zoho's own error on
save and nothing reaches LAX. The asynchronous **hold** is the backstop for what Zoho cannot check
(state that lives only in LAX, such as an open basket or an original not yet in the register), for a
limit that moved between LAX's last write and the save, and for edits by profiles that bypass the
rules.

| Situation | What LAX does | What staff see in LAX Admin | What staff see in Zoho |
| --- | --- | --- | --- |
| Zoho-owned field changed in Zoho | Applies it. If a lax.art listing, Shop listing or Bid lot copies the field, raises the existing catalogue change so staff decide whether the copy follows (live lots and paid orders are never changed silently). | "Catalogue changes" section on the record (existing `CatalogueChanges`). | Their edit, as saved; `LAX_Sync_State` `Waiting for LAX`, then `Applied`. |
| Zoho edit that breaks a limit Zoho can check | Nothing: Zoho refuses the save. | — | Zoho's validation message, e.g. "This edition has sold prints, so its size cannot be raised." |
| Zoho-owned field edited in LAX | Not possible: no input is drawn, and the admin APIs refuse the field for a Zoho-linked record with `409 managed_in_zoho`. | Field shown as `SourcedField` with source "From Zoho" and an "Open in Zoho" button. | — |
| `LAX_*` field edited in Zoho | Only possible for Administrator (the integration user has its own profile, section 6). The next event or pass writes LAX's value back, as the listing and location passes already do. Logged as drift with who and when (from the Zoho record's modified-by). | Drift count in Sync health; a drift by a named user also goes to the integration owner in the daily alert (2.5). | Value returns to LAX's. |
| Identity code (`Reference_Stock_Code`, `Print_Group_ID`, `LAX_Run_Ref`, `SKU`) changed in Zoho | Never applied. Existing stock-code conflict card; for the other codes the same card with that field name. | Conflict card (existing `ConflictCard`): "Keep LAX's". "Accept Zoho's" stays only for a legacy stock code that came from Zoho before the switch; a code LAX issued is never replaced (10.2). | Read-only for staff, so normally impossible. |
| `Status` | Existing compare-and-set, unchanged. | Existing "Zoho Status" conflict. | Existing behaviour. |
| Zoho value LAX cannot apply (a **hold**) | Keeps the last applied value, records one open hold per field and reason, and writes every open reason to `LAX_Sync_Issue` and `Held` to `LAX_Sync_State`. Re-checked when Zoho changes and when the LAX state it depends on changes (3.3). | `HoldCard` on the record and a row in the From Zoho queue (3.2). | `LAX_Sync_State` = `Held`; `LAX_Sync_Issue` lists each reason, e.g. "Edition size 20 is below the 24 numbers already allocated. LAX keeps 25. Change Total_Edition_Quantity to 24 or more." |
| Record deleted in Zoho | Existing `zoho-product-gone` handling for Products. For a print run with editions or orders: hold, nothing deleted in LAX, listing withdrawn from sale. | `HoldCard`. | Recycle bin; restore to clear. |

**What Zoho shows while a hold is open.** The Zoho-owned field shows the value staff saved, which LAX
is not using. So that no one reads it as fact, every layout's "LAX (read-only)" section shows
`LAX_Sync_State` = `Held` at the top, `LAX_Sync_Issue` with every reason, and the values LAX is actually
using where they matter: `Edition_Ledgers.Total_Edition` ("as applied by LAX") for the edition size,
and `LAX_Listing` / `LAX_Stock_Available` for what is on sale. A Zoho custom view "Held by LAX"
(`LAX_Sync_State` = `Held`) lists them, and reports that count edition sizes or prices filter on
`LAX_Sync_State` not `Held` or use the ledger's applied size.

Checked at entry in Zoho (validation rules, section 6), and again by LAX as a hold:

- `Numbered`: `Total_Edition_Quantity` below `LAX_Highest_Number_Allocated`, or an allocation below its
  `LAX_Allocated_*`; the three allocations not adding up to the total.
- `Numbered`: **`Total_Edition_Quantity` raised once `LAX_First_Sale` is filled.** A numbered edition
  cannot be enlarged after its first sale (owner decision 2026-11-22): it would misrepresent the
  edition to earlier buyers and change the `ED ##/TOTAL` wording on what they hold. Before the first
  sale a raise is allowed and LAX creates the extra numbered prints. Lowering stays allowed down to
  the highest number allocated.
- `Open`: a `Total_Edition_Quantity` or allocation filled in; an `Open_Ratio_*` part below 0, not a
  whole number, or all three 0. A **lower** part, including a lower `Open_Ratio_Collector`, is **not**
  a hold: it starts a new ratio period (1.3) and prints already made keep their holder.
- `Edition_Type` changed once `LAX_First_Sale` is filled.
- `Linked_Original_Artwork`, `Run_Role` or `Main_Print_Run` changed once the run has a register row.
- `Base_Price` below `LAX_Price_Floor`.
- `Artist` changed on a Product once `Reference_Stock_Code` is filled, or `Collection_Code` set to a
  value other than the collection segment of that code (blank, or the segment itself, is not held).
- A typed `Reference_Stock_Code` on a new Product after the switch.

Checked only by LAX (Zoho cannot see the state), as a hold:

- `Linked_Original_Artwork` pointing at a Product that is not yet an original in the register
  (re-checked when the original arrives, 3.3).
- A frame removed from `Frames_Offered` while an unsold, authorised edition with that frame or an open
  basket uses it (the listing stops offering it for new sales; existing reservations complete;
  re-checked when the basket closes).
- A size or paper change once `LAX_Run_Ref` is filled (normally refused by the validation rule in
  section 6; this is the backstop for a bypass). `LAX_Run_Ref` is built from them and is never
  re-derived, and a run with authorised editions was printed on the old specification; the fix is a
  new companion run.
- A companion with the same size and paper as another run of the same original, or whose
  `Main_Print_Run` is not that original's main run.
- Two `Print_Products` with `Run_Role` = `Main` linked to the same original
  (`original_has_several_main_runs`, already a fatal reason in the mirror).
- An unknown code in a picklist (a value added in Zoho that is not in the LAX list).

Holds for Bid items: `Item_Type` changed after a lot was created; `Restricted_Material` not `None` and
not cleared for its current value. (A consignor mismatch is no longer a hold: LAX owns the consignor,
1.2.)

**Price changes.** `Base_Price` may be changed by the Print manager and Administrator profiles only.
A change at or above the floor applies to new baskets at once (open baskets keep their snapshot) and
is listed in the record's Catalogue changes for information; it needs no review in LAX.

### 3.2 Staff UI (staff-ui kit)

- **Read-only fields:** `SourcedField` / `SourceMark` from `packages/staff-ui/src/display/sourced-field.tsx`,
  with `source="From Zoho"` and `emptyText="Not in Zoho yet"`. A record page groups them in one
  `Section` ("Catalogue", description "Edited in Zoho and kept up to date here.", as on the From Zoho
  record today).
- **One wording everywhere:** the source mark is **From Zoho** (as the kit and the shipped apps use
  today, `apps/shop-admin/src/components/artworks/zoho-owned-details.tsx:18`,
  `packages/staff-ui/src/display/sourced-field.tsx:6`) and the button is **Open in Zoho** (as
  `sold-while-live.ts:77` already says). PR 4 changes the five "Edit in Zoho" buttons in one go and
  records the pair in [the staff design standard](staff-design-standard.md). "Managed in Zoho" is not
  used.
- **Open in Zoho:** the existing secondary `StaffButtonLink` with the external-link icon. Added to the
  LAX Shop prints listing and the Bid lot detail when the item is Zoho-linked. States: while the
  record link loads, the button is drawn disabled at its full size (no layout shift); with no Zoho
  record yet, it is not drawn and the section shows "Not in Zoho yet"; when the record URL cannot be
  built, the button is replaced by the Zoho record id with a `CopyButton`. Staff without a Zoho seat
  still see the button; Zoho's own sign-in page tells them they need one, and the button's tooltip
  says "Opens the record in Zoho CRM (needs a Zoho login)".
- **Holds: a new `HoldCard` in `packages/staff-ui`**, not `ConflictCard`. `ConflictCard` is a
  two-action "Needs a decision" card
  (`apps/shop-admin/src/components/from-zoho/conflict-card.client.tsx:43-58`); a hold has no decision
  to make in LAX, so its wording and buttons would be wrong. `HoldCard` is composed from kit parts:
  a `Notice tone="warning"` heading ("Held: LAX is still using its earlier values"), an `IssueList`
  with one row per open reason (what Zoho says, what LAX keeps, what to change, each with
  `tag` = the Zoho field name), the time the hold opened (`RelativeTime`), and one **Open in Zoho**
  button. No accept or keep buttons. When a hold depends on LAX state (an open basket, an original not
  yet in the register), its row says so ("Clears by itself when the basket closes"). The From Zoho
  queue shows held records through `AttentionList`, newest hold first, filterable by reason.
- **Kit moves:** `ConflictCard`, `CatalogueChanges` and `ZohoMirrorBadge` live in `apps/shop-admin`
  and `WhereItIsChip` in `apps/web`; they are not in the kit today. Holds on Bid lots are shown in
  `apps/web`, so PR 4 moves `ConflictCard` and `CatalogueChanges` into `packages/staff-ui` beside the
  new `HoldCard`, and both apps import them from there. (`WhereItIs` is already in the kit,
  `packages/staff-ui/src/display/where-it-is.tsx`.)
- **Blocking notices:** a hold that blocks a sale also shows on the listing as
  `Notice tone="warning"` ("This frame can't be sold yet: FRN is not in the run's frames in Zoho").
- **Edit forms:** LAX-owned fields stay normal inputs in `FormPage` / `StaffFormDialog`; Zoho-owned
  fields render as `SourcedField` in the same grid position, so the form keeps its shape.
- **Where it is / Mirrored to Zoho:** existing `WhereItIsChip` and `ZohoMirrorBadge`.
- **Zoho layout:** a section "LAX (read-only)" at the bottom of each layout holding `LAX_Sync_State`
  and `LAX_Sync_Issue` first, then every other `LAX_*` field and the identity code, so Zoho users see
  where an item is, and whether LAX has taken their change, without opening LAX.

Copy follows the staff design standard: plain words, the system named, the fix stated ("Change it in
Zoho. It arrives here by itself.").

### 3.3 Hold lifecycle

- **Opened** by the inbound sync, one hold per record, field and reason, with the Zoho value, the
  value LAX keeps and the Zoho `Modified_Time` it was seen at. Several holds can be open on one
  record; `LAX_Sync_Issue` lists all of them and `LAX_Sync_State` is `Held` while any is open.
- **Re-checked when Zoho changes** (notice, incremental or nightly pass), as today.
- **Re-checked when LAX changes**, for the holds that depend on LAX state. Each hold records what it
  waits for (`waits_for`: `zoho_edit`, `basket_closed`, `original_in_register`, `reservation_done`).
  The LAX changes that can clear them (a basket checked out, abandoned or expired, a reservation
  completed or released, the original's register entry created) enqueue a re-check of the records
  whose holds wait for them, through a small re-check hook PR 3 adds where those changes are made
  (no domain event exists for basket expiry today). As a safety net, the 15-minute incremental pass
  also re-checks every open hold that waits for LAX state. Print runs whose `Linked_Original_Artwork` was not yet in the register are re-queued when
  that original's entry is created (flow 2.1).
- **Closed** automatically when the re-check passes: LAX applies the value, removes the reason from
  `LAX_Sync_Issue`, and sets `LAX_Sync_State` to `Applied` when none is left. Closed holds stay in the
  record's history.
- **Visible in alerts:** hold count and oldest open hold are alerted (2.5), so a hold nobody fixes is
  noticed.

## 4. Migration of existing print groups and SKUs

Originals need no migration (already Zoho-master). Bid items are new. Prints were created by LAX and
mirrored to Zoho, so the job is to make Zoho's records complete and correct, link them, and then
reverse the direction, without creating a second record for anything.

### 4.1 Inventory and match keys

| Thing | LAX side | Zoho side | Match on |
| --- | --- | --- | --- |
| Main run (print group) | main-run `shop_artwork` with `source_original_artwork_id`; register `LAX-PRT` row (`zoho_product_id` = `Print_Products` id) | `Print_Products` | 1. register row's `zoho_product_id` = record id; 2. `Print_Group_ID` = `printCodeForOriginal(original stock code)`; 3. `Linked_Original_Artwork` = original's `zoho_product_id` |
| Companion run | companion `shop_artwork` linked to its main run | none today (companions were never mirrored) | Always `lax_only`: created with `Run_Role` = `Companion`, keyed on `LAX_Run_Ref` |
| Ledger | — | `Edition_Ledgers` | `LAX_Mirror_Key` = `group:{code}` (main), `run:{LAX_Run_Ref}` (companion, new) |
| SKU | SKUs on paid order lines (`buildPrintSku`) | `Print_SKUs` | `SKU` |

Every LAX listing already has one size, one paper and one price (single columns on `shop_artwork`),
so each run maps to one `Print_Size`, one `Print_Paper` and one `Base_Price` with no choice to make.

### 4.2 Dry-run report first

A worker script `zoho:catalogue-master-migrate --dry-run` (shape of `zoho:catch-up-after-live`) reads
LAX and Zoho, writes nothing to either, and records one row per run in a report table (shape of
`zoho_artwork_sync_outcome`, run id `migrate:dry_run:<date>`) plus a CSV. Each run gets one class:

| Class | Meaning | Action on apply |
| --- | --- | --- |
| `matched` | One Zoho record by all keys, Zoho-owned fields agree | Link only. |
| `matched_fill` | Matched; Zoho has blanks LAX can fill (new fields `Run_Role`, `Print_Size`, `Print_Paper`, `Frames_Offered`, `Base_Price`, proofs, and the `LAX_*` limit fields) | One last LAX → Zoho write of the blank fields only. |
| `matched_open_convert` | Matched open run. Today's mirror wrote edition-row counts into `Total_Edition_Quantity` and the allocations, which are not a plan | Explicit conversion: blank `Total_Edition_Quantity` and the three allocations, write `Open_Ratio_*` from LAX's split, and fill `Edition_Ledgers` actuals from LAX's rows (below). |
| `matched_differs` | Matched; a Zoho-owned field differs and is not blank in Zoho, for a reason other than the open conversion | Nothing written. Listed with both values for staff to settle in Zoho before the flip. |
| `lax_only` | No Zoho record (mirror was off or in dry run, and every companion run) | Created in Zoho from LAX, keyed on `Print_Group_ID` (main) or `LAX_Run_Ref` (companion) (upsert, so a rerun cannot duplicate). |
| `zoho_only` | Zoho record with no LAX listing | Adopted by the inbound sync after the flip if valid; reported. |
| `ambiguous` | Several Zoho records for one original or code | Nothing. Staff merge in Zoho. |
| `blocked` | Several main runs, unusable stock code, original not in the register, two runs of one original with the same size and paper | Nothing. Staff fix in LAX. |

**Existing open runs.** An open run made before the collector share has an artist / LAX split in whole
percentages that add up to 100 (`OpenSplit`, `edition-run.ts:28`, checked at `:192-194`). Its ratio is
written as parts with no conversion of meaning: `Open_Ratio_Collector` = 0, `Open_Ratio_Artist` =
`artistPct`, `Open_Ratio_LAX` = `laxPct` (a 70 / 30 split becomes 0 / 70 / 30, the same division).
`Total_Edition_Quantity` and the allocations are blanked, because by rule 6 they are numbered-only.
Nothing changes silently: no print already made changes holder, and a collector share starts only if
staff set one (in Shop Admin before PR 4, in Zoho after), as a new ratio period. Because the open
conversion is its own class, `matched_differs` is left for real disagreements. The report also lists
Zoho reports and custom views that read the numbered fields of open groups, for the Zoho admin to
repoint at `Edition_Ledgers`.

Also reported: ledgers missing or orphaned, SKUs sold in LAX but missing in Zoho, SKUs in Zoho with
parts outside the run's (to-be-seeded) offer, and duplicate SKU records.

### 4.3 Freeze, apply, canary, flip, and rollback

Sandbox first, then production with the owner's go. In each environment:

1. Zoho admin creates the new fields, layout rules and validation rules (section 6). Run the dry run;
   review.
2. Settle `matched_differs`, `ambiguous` and `blocked` until the dry run shows only `matched`,
   `matched_fill`, `matched_open_convert`, `lax_only`, `zoho_only`.
3. **Freeze** both sides before writing anything. LAX Shop Admin stops accepting edits to the
   Zoho-owned print fields (flag `PRINT_CATALOGUE_MASTER=zoho`; edits refused with
   `managed_in_zoho`). Zoho admin makes the `Print_Products` catalogue fields read-only for staff
   profiles for the length of the cut-over. Sales continue; only catalogue edits stop. **The outbound
   group mirror goes to `dry_run` (shadow) here**, not at the flip: the `group` trigger kind
   (`shop.editions.allocated`, `shop.artwork.updated`) keeps firing while sales continue, and live it
   would write `Total_Edition_Quantity`, the allocations, `Edition_Type` and
   `Linked_Original_Artwork` back from LAX, including counts on open runs that step 5 blanks. In
   shadow it only reports what it would write. It stays in shadow through apply, verify and canary
   (steps 5 to 10) and the shadow period (step 11). The order mirror (`Print_Sold`, `Print_SKUs`,
   ledger counters, framing, dispatch) stays live.
4. **Final dry run** under the freeze. It must show the same classes as step 2 (nothing new can
   appear, since neither side can be edited).
5. **Apply** (`--apply`): fill blanks, convert open runs, create `lax_only` records, link.
6. **Verify**: rerun the dry run; it must show only `matched`. Anything else stops the cut-over.
7. Zoho admin applies the final field permissions (unfreezing the Zoho-owned fields for staff) and
   the `LAX print notice` workflow rule.
8. Inbound print sync `ZOHO_PRINT_CATALOGUE_MODE=dry_run`: a full pass must report zero changes.
9. **Canary**: `ZOHO_PRINT_CATALOGUE_MODE=live` for an allow-list of runs only
   (`ZOHO_PRINT_CATALOGUE_ALLOWLIST`, Zoho record ids, the same idea as the integration's existing
   `canary` delivery mode, `ZohoDeliveryMode` in `apps/worker/src/integrations/zoho/zoho-crm-config.ts:28`).
   Choose about ten runs covering numbered, open, a companion and one with sales. The group mirror is
   in shadow (step 3), so nothing overwrites a Zoho edit to an allow-listed run. Watch for a week:
   holds, drift, Zoho edits applied as expected.
   **Runs not on the allow-list, steps 7 to 10.** Step 7 unfreezes the Zoho-owned fields for every
   run, because Zoho field permissions cannot be set per record, so staff can edit any run from
   step 7. An edit to a run not on the list is **not applied and not overwritten**: the record stays
   `LAX_Sync_State` = `Waiting for LAX`, the inbound pass reports it as a `dry_run` outcome ("would
   apply") in the Last check view, the shadowed group mirror does not write it back, and it is
   applied at step 10. The staff note for the canary week says so. LAX keeps selling on its current
   values for those runs until then.
10. **Live for all**: clear the allow-list. The first full pass applies the edits waiting since step 7
    (the `dry_run` reports of steps 8 to 9 list them in advance).
11. **Shadow the old mirror**: the outbound group mirror, in `dry_run` since step 3, stays there for
    two to four weeks after step 10,
    comparing what it would have written with Zoho's values (the differences are the Zoho edits
    applied since the flip). Then retire it (4.4) and delete its code.

**Rollback**

- **Before step 5:** lift the freeze and set the flag back; nothing has been written.
- **Between step 5 and step 9:** set the mode to `off` and the flag back. The apply only filled
  blanks, converted open runs and created records, so LAX's values are still LAX's. The open
  conversion is reversed **explicitly**, not by waiting for the next mirror event: set the group
  mirror back to `live` and run a one-off full re-mirror of every linked run (a replay of the
  `group` trigger for each, shipped with the revert script in PR 3 and run with `--dry-run` first),
  which writes LAX's counts and allocations back to Zoho; then check that Zoho matches the
  pre-apply values. If validation rules fire on API writes (section 6), the Zoho admin disables the
  open-run rule before the re-mirror. Zoho edits made after step 7 are listed by the `--dry-run`
  before they are overwritten.
- **After step 9 (flip done, Zoho edits applied):** a reverse script
  `zoho:catalogue-master-revert --dry-run | --apply` copies the Zoho-owned print fields of every
  linked run back into LAX's listing fields (only where they differ, with a reason "reverted from
  Zoho master" in the listing history), then sets `ZOHO_PRINT_CATALOGUE_MODE=off`,
  `PRINT_CATALOGUE_MASTER=lax` and the shadowed group mirror back to `live`. **Edits made in Zoho
  after the flip are kept**, because the script copies them into LAX first. Edits made in Zoho after
  the revert are overwritten by the mirror as before the design; the revert note to staff says so,
  and the Zoho admin restores the pre-design field permissions. Runs created in Zoho after the flip
  keep their register rows and listings. The revert script ships in PR 3 and is tested in the sandbox
  before the production flip.

### 4.4 The existing print-group-mirror consumer

- The `group` trigger kind (`shop.editions.allocated`, `shop.artwork.updated` in
  `FULFILMENT_TRIGGER_KINDS`, `packages/types/src/zoho-mirror.ts`) is switched to `dry_run` at the
  freeze (shadow, 4.3 step 3), stays there through apply, verify, canary and the shadow period
  (steps 5 to 11), and is removed after the shadow period, behind the same flag.
  `PrintGroupMirror.deliver` then no longer upserts `Print_Products` catalogue fields.
- Its other two jobs move: issuing the `LAX-PRT` register row goes to the inbound print sync (2.2), and
  creating the `Edition_Ledgers` record goes to the inbound sync too (still LAX-owned, still keyed on
  `LAX_Mirror_Key`).
- The `zoho_fulfilment` consumer stays for orders: `Print_Sold`, `Print_SKUs`, ledger counters,
  framing and dispatch are unchanged, except that the SKU write first checks the parts against the
  run's Zoho offer (a part outside it fails the order for staff, as an unmappable part does today),
  companion runs get their own ledger, and the consumer also writes `LAX_First_Sale`,
  `LAX_Highest_Number_Allocated`, `LAX_Allocated_*` and `Held_For_Collector`.
- Pending or dead-lettered group deliveries are closed as skipped `superseded_by_zoho_master` by the
  migration script; the "Mirrored to Zoho" badge and the skip-reason contract test
  (`zoho-mirror-skip-reasons.contract.test.ts`) learn the new reason.

### 4.5 Existing LAX Shop prints seed Zoho

Yes, once (open question 9.4): `matched_fill`, `matched_open_convert` and `lax_only` above are that
seed. After the flip LAX never writes a Zoho-owned print field again (unless the revert is run).

### 4.6 Rejected alternative: staff create every SKU in Zoho

Staff would create each `Print_SKUs` record (frame, holder) and LAX would only fill the code. Rejected
for v1: up to 12 records per run, a holder part that is really LAX's allocation, and a new
duplicate-parts conflict. The chosen design gives Zoho the same control (which variants exist) with
three fields on the run.

## 5. Bid item categories and fields

First categories (open question 9.3): **Watches**, **Jewellery**, **Objects**. Each is an `Item_Type`
value with its own section in the one Zoho `Products` layout, shown by a layout rule on `Item_Type`. All fields are **Z** and **NEW**; LAX stores them in
`category_details` and maps the marked ones into the lot prefill.

Common to all three: `Maker`, `Maker_Code`, `Year` (or "circa" in `Period`), `Dimensions`,
`Materials`, `Condition_Summary`, `Provenance`, `Restricted_Material`, `Proposed_Consignor`, `Unit_Price`
(reference value), images; `LAX_Consignor` read-only (1.2).

| Category | Fields (API name, type) | In the lot prefill |
| --- | --- | --- |
| Watches (`WAT`) | `Watch_Model` text; `Watch_Reference` text; `Serial_Number` text (internal, never published, hidden from all but Bid specialists and Administrator); `Movement` picklist (Automatic, Manual, Quartz, Other); `Case_Material` text; `Case_Diameter_mm` number; `Bracelet_Strap` text; `Box_And_Papers` picklist (Box and papers, Box only, Papers only, Neither); `Service_History` multi-line | Maker, model, reference, movement, case, diameter, box and papers |
| Jewellery (`JWL`) | `Jewellery_Type` picklist (Ring, Necklace, Bracelet, Earrings, Brooch, Other); `Metal` picklist (Yellow gold, White gold, Rose gold, Platinum, Silver, Other); `Hallmark` text; `Gemstones` multi-line; `Total_Carat_Weight` decimal; `Gem_Certificate` text (lab and number); `Ring_Size` text; `Weight_g` decimal | Type, metal, hallmark, gemstones, carat weight, certificate, size, weight |
| Objects (`OBJ`) | `Object_Type` picklist (Furniture, Ceramics, Glass, Silver, Sculpture, Design, Other); `Period` text; `Origin` text; `Marks` text; `Weight_kg` decimal | Type, maker, period, origin, materials, marks, dimensions |

The Bid lot's category is chosen from the `Item_Type` (and sub-type) through a fixed map to LAX Bid
`category` slugs held in LAX, so Zoho picklist labels can be reworded without breaking lot categories.

## 6. Zoho admin setup checklist

Sandbox (`laxintegrationtest`) first, then production. LAX never creates Zoho fields.

**Fields**

- [ ] `Products`: `Item_Type` (picklist, default `Artwork`; mass-update existing Products to
      `Artwork`), `Maker`, `Maker_Code`, `Materials`, `Condition_Summary`, `Provenance`,
      `Restricted_Material`, `Proposed_Consignor` (lookup), `LAX_Consignor` (text), category fields
      (section 5), `LAX_Estimate`, `LAX_Sync_State` (picklist), `LAX_Sync_Issue` (multi-line).
- [ ] `Print_Products`: `Run_Role` (picklist), `Main_Print_Run` (lookup to `Print_Products`),
      `Open_Ratio_Collector`, `Open_Ratio_Artist`, `Open_Ratio_LAX` (whole numbers, defaults 10 / 10 /
      4), `Print_Size`, `Print_Paper` (single-select picklists), `Frames_Offered` (multi-select),
      values exactly the LAX codes (display labels may add the name), `Base_Price` (currency),
      `Proofs_AP`, `Proofs_PP`, `Proofs_HC`, `Proofs_BAT`, `LAX_Run_Ref`, `LAX_Listing`,
      `LAX_Listing_Link`, `LAX_Listing_Updated`, `LAX_Stock_Available`, `LAX_First_Sale` (date),
      `LAX_Highest_Number_Allocated`, `LAX_Allocated_COL`, `LAX_Allocated_ART`, `LAX_Allocated_LAX`,
      `LAX_Price_Floor` (currency), `LAX_Sync_State`, `LAX_Sync_Issue`, optional `LAX_Edition_Facts`.
- [ ] `Edition_Ledgers`: `Held_For_Collector` (number); relabel `Total_Edition` "Edition size as
      applied by LAX".
- [ ] Confirm `Print_Sold` is a checkbox on `Print_Products` (any print of the run sold) and a number
      on `Edition_Ledgers` (the run's prints sold), as on `main` since #1588; confirm the record name
      API name on `Print_Products`.

**Layouts and layout rules**

- [ ] `Products`: **one** layout. Zoho chooses a layout when a record is created, and a picklist
      value cannot switch it, so the Watch, Jewellery and Object sections are shown by layout rules on
      `Item_Type`. `Proposed_Consignor` hidden once `LAX_Consignor` is filled. Ends with a "LAX
      (read-only)" section, `LAX_Sync_State` and `LAX_Sync_Issue` first.
- [ ] `Print_Products`: one layout; "Run" section (role, main run), "Edition" section (type; total and
      allocations shown only for `Numbered`; `Open_Ratio_*` shown only for `Open`; proofs), "Offer"
      section (size, paper, frames, base price), "LAX (read-only)" section.
- [ ] Custom views "Held by LAX" (`LAX_Sync_State` = `Held`) on `Products` and `Print_Products`.

**Profiles and field permissions**

- [ ] A dedicated **integration profile** for the integration user, least privilege: read the
      catalogue modules, write only the `LAX_*` fields, identity codes, `Edition_Ledgers`,
      `Print_SKUs`, `Framing_Jobs`, `Dispatch_Fulfilments` and `Status`; no setup access. Not
      Administrator.
- [ ] `Products`: `Collection_Code` picklist (values = LAX collection registry, section 10.2);
      `Maker_Code` as a picklist of the LAX maker registry. Bid fields (1.2, section 5) visible only
      to Bid profiles; `Serial_Number` only to Bid specialists and Administrator.
- [ ] `Print_Products`: `Base_Price` editable only by the Print manager and Administrator profiles;
      `LAX_Price_Floor` visible only to them.
- [ ] `Artists`: `Artist_Code1` read-only for staff (LAX writes it from its registry); retire
      `Artist_Code2` after the registry backfill.
- [ ] Every `LAX_*` field, `Reference_Stock_Code`, `Print_Group_ID`, `LAX_Run_Ref`: read-only for
      every profile except the integration profile (Administrator keeps settings access by design;
      its edits are logged as drift, 3.1).
- [ ] `Edition_Ledgers` and `Print_SKUs`: module read-only for staff profiles (no create, edit,
      delete).
- [ ] `Framing_Jobs`, `Dispatch_Fulfilments`: unchanged (staff keep QC and In Transit steps).

**Uniqueness**

- [ ] Unique: `Products.Reference_Stock_Code`, `Print_Products.Print_Group_ID`,
      `Print_Products.LAX_Run_Ref`, `Print_SKUs.SKU`, `Edition_Ledgers.LAX_Mirror_Key`,
      `LAX_Order_Ref` (existing requirement).
- [ ] Confirm in the sandbox that a unique field accepts several blank values (`Print_Group_ID` and
      `LAX_Run_Ref` are blank until LAX writes them; `Print_Group_ID` stays blank on companions). If
      it does not, LAX matches new runs by record id only and uniqueness is added after the backfill.

**Validation rules (entry checks, rule 7)**

Standard rules compare fields on the record; rules that need the old value (a raise, a change of a
locked field) are function-based. Confirm in the sandbox what function-based validation can do in
this org's Zoho edition before PR 2; anything it cannot do stays a LAX hold only (3.1). Also confirm
in the sandbox **whether validation rules fire on API writes** by the integration user, not only on
saves in the Zoho UI: the open-run rule refuses numbered values that the group mirror would write if
it were live, the apply step writes into records the rules cover, and the revert re-mirror (4.3)
writes counts back onto open runs. If they fire on API writes, the revert first disables the open-run
rule (Zoho admin) and the cut-over keeps the group mirror in shadow as above; record the answer before
PR 3.

- [ ] `Print_Products`, `Numbered`: `Collector_Allocation + Artist_Allocation + LAX_Allocation =
      Total_Edition_Quantity`; `Total_Edition_Quantity >= LAX_Highest_Number_Allocated`; each
      allocation `>=` its `LAX_Allocated_*`.
- [ ] `Print_Products`, `Numbered` (function-based): `Total_Edition_Quantity` may not rise when
      `LAX_First_Sale` is filled.
- [ ] `Print_Products`, `Open`: `Total_Edition_Quantity` and the allocations blank; `Open_Ratio_*`
      whole numbers, not negative, sum above 0.
- [ ] `Print_Products` (function-based): `Edition_Type` may not change when `LAX_First_Sale` is
      filled; `Linked_Original_Artwork`, `Run_Role` and `Main_Print_Run` may not change when
      `Print_Group_ID` or `LAX_Run_Ref` is filled; `Print_Size` and `Print_Paper` may not change when
      `LAX_Run_Ref` is filled (the reference is built from them and never re-derived, 1.3).
      `Main_Print_Run` required for a companion.
- [ ] `Print_Products`: `Base_Price >= LAX_Price_Floor` when the floor is filled;
      `Linked_Original_Artwork` required.
- [ ] `Products`: `Maker` required when `Item_Type` is not `Artwork`; `Reference_Stock_Code` blank on
      create (after the switch).
- [ ] `Products` (function-based): `Artist` may not change when `Reference_Stock_Code` is filled;
      `Collection_Code` may then only be blank or the code's collection segment (so the backfill of
      existing originals from blank to the segment is allowed).

**Automation and access**

- [ ] Workflow rule `LAX print notice` on `Print_Products` (created or edited, not by the integration
      user), same shape as `LAX artwork notice`, to a new route with its own shared secret, sending
      the record id and `Modified_Time` (required).
- [ ] `LAX artwork notice` sends `Modified_Time` (now required).
- [ ] No workflow, blueprint or function may write a `LAX_*` field or an identity code.
- [ ] OAuth: the refresh token already reads custom modules (`ZohoCRM.modules.custom.READ`) and
      writes them for the mirror. Before PR 2, confirm with the existing scope-health check
      (`apps/worker/src/integrations/zoho/zoho-scope-health.ts`) that
      `Print_Products` read and update are covered; regenerate the token if scopes are added.

## 7. Risks and test plan

**Risks**

| Risk | Mitigation |
| --- | --- |
| A duplicate run or SKU during the flip | Upserts keyed on unique fields; edits frozen before apply; dry-run report must be clean before apply and show only `matched` after; `ambiguous` never auto-resolved. |
| Edits made in LAX between the last dry run and apply | Freeze before the final dry run and apply (4.3 steps 3 to 5). |
| The flip goes wrong after Zoho edits are applied | Canary allow-list first; old mirror shadowed in `dry_run`; tested revert script that copies Zoho edits back into LAX (4.3). |
| A Zoho edit lowers an edition below what was sold | Refused on save by a validation rule against `LAX_Highest_Number_Allocated` / `LAX_Allocated_*`; hold as backstop; tested per bucket. |
| A numbered edition enlarged after sales | Refused on save once `LAX_First_Sale` is filled; hold as backstop; tested. |
| Zoho shows a value LAX is not using | Entry validation keeps holds rare; while one is open Zoho shows `LAX_Sync_State` = `Held`, every reason, and the applied values (3.1); "Held by LAX" view; hold alerts. |
| A hold that waits for LAX state never clears | LAX-side re-check hook plus the 15-minute safety net (3.3); oldest-hold alert. |
| Open-edition shares drift from the ratio with small batches | Cumulative largest-shortfall apportionment: every running total is within one print of its share whatever the batch sizes (1.3); tested. |
| An open-edition ratio change moves prints already made | A ratio change starts a new period; prints already given keep their holder; tested. |
| Held-for-collector prints confused with LAX's own | Shown separately in `Edition_Ledgers.Held_For_Collector` and in LAX Admin; transfer on the original's sale tested. |
| Staff keep editing in LAX Shop out of habit | Fields drawn read-only with "Open in Zoho"; API refuses with `managed_in_zoho`. |
| Gallery print sale and an online checkout take the same edition | Allocation stays inside LAX's existing edition reservation transaction; the gallery path uses it. |
| Price changes in Zoho during an open basket | The basket keeps the price it was priced at (existing snapshot); new baskets take the new price. |
| A lost webhook leaves LAX a day behind | 15-minute incremental check (2.5). |
| API credits at the first full pass or under load | Batched COQL sized to the page limit; first pass at night; credit floor stops passes before credits run out (2.5). |
| The integration user's broad rights | Dedicated least-privilege profile (section 6). |
| Residual race on Status | Unchanged and documented in zoho.md; retired in a later phase (9.11). |
| Category picklist labels renamed in Zoho | LAX maps codes, not labels; unknown value is a hold, not a crash. |

**Test plan**

1. **Unit** (pure, in `@auction/artwork-register-contracts`): ownership table per item type and
   module; every hold rule of 3.1 (numbered size below allocated, bucket below allocated, **a raise
   after the first sale refused and a raise before it allowed**, type change after a sale, original
   link, run role and main run, frame removal, size or paper change once `LAX_Run_Ref` is filled,
   duplicate size and paper across runs of one original, price below floor, artist or collection
   change after the code is issued); open runs refuse a total or allocation, a lower `Open_Ratio_*`
   part is not a hold; several holds on one record all listed; SKU-in-offer check; `LAX_Run_Ref`
   derivation, written once and never re-derived (a later size or paper value on the record leaves
   it, and the ledger key `run:{LAX_Run_Ref}`, unchanged and raises the hold); `OBJ` stock codes; migration classifier on fixture pairs, including an existing open
   run (`matched_open_convert`, 70 / 30 → 0 / 70 / 30, nothing re-divided) and a companion run
   (`lax_only`). Open-edition apportionment (in the shop domain, in the collector-share PR):
   cumulative largest shortfall with ties collector, artist, LAX; any split of n prints into batches
   gives the same holders; every running total stays within one print of its exact share over a grid
   of ratios and n up to 1,000; 10 / 10 / 4 reproduces the sequence and totals in 1.3; a ratio change
   starts a new period and never moves a print; held-for-collector before the original sells,
   unsold held prints transfer to `COL` on the sale and sold ones stay `LAX`; the result is the same
   whether the ratio came from Shop Admin or Zoho.
2. **Integration** (worker, real Postgres, fake Zoho gateway): inbound print sync create (main and
   companion), update, hold, recover; hold re-checked and cleared by a LAX-side change (basket closed,
   original arrives) without a Zoho edit; `LAX_Sync_State` and multi-line `LAX_Sync_Issue` written;
   write-back failure retried without a second intake; ledger creation including `Held_For_Collector`;
   order mirror refusing a SKU outside the offer and writing the `LAX_*` limit fields; migration dry
   run writes nothing; apply is idempotent on rerun; canary allow-list applies only listed runs;
   revert script copies Zoho edits back and is idempotent; the group trigger is in `dry_run` from the
   freeze and writes nothing during apply, verify and canary; an edit to a run off the allow-list is
   reported, not applied or overwritten, until the allow-list is cleared; the step 5–9 re-mirror
   restores the pre-apply values; notice route refuses a future
   `modifiedTime` and is rate-limited; credit floor stops passes.
3. **Sandbox end to end** (`laxintegrationtest`, test env pointed at the sandbox): create an original
   and its main run in Zoho; see the register row, Shop draft listing, `Print_Group_ID` and
   `LAX_Run_Ref`; add a companion run in another size; publish; buy online and record a gallery sale;
   check `Print_SKUs`, ledger counters, `LAX_Stock_Available` and `LAX_First_Sale`; try to raise the
   numbered size and see Zoho refuse the save; lower it below allocated with a validation rule
   bypassed (Administrator) and see the hold in both systems, with `HoldCard` in LAX and
   `LAX_Sync_State` = `Held` in Zoho; create an open run with the default ratio, add batches of 1, 2
   and 3 before the original is sold (collector prints held, shown in `Held_For_Collector`), sell one
   held print, sell the original (unsold held prints transfer to `COL`, the sold one stays `LAX`), add
   a batch (collector prints `COL`), lower `Open_Ratio_Collector` in Zoho and see it apply from the
   next print only; create a watch with a proposed consignor, attach the agreement and see
   `LAX_Consignor`, offer at auction, run a test sale to sold and to unsold; try to edit a `LAX_*`
   field as a staff profile and confirm Zoho refuses; run the full cut-over of 4.3 including the
   revert.
4. **Test env dry run against production-shaped data**: run the migration dry run on the test copy;
   the report is reviewed by the owner before any apply.
5. **Production**: freeze, final dry run, owner review, apply, verify, canary, live for all, shadow,
   spot-check ten runs and their SKUs.

## 8. PR plan

Each PR is small, behind an `off` default, and leaves today's behaviour unchanged until its mode is
switched. The ID and naming conventions that are not part of the catalogue flip (deal names, document
names, `STO` storage instructions, `PRN` printing jobs) have their own design note,
[ID conventions outside the catalogue flip](id-conventions-outside-catalogue.md).

| # | Scope | Acceptance |
| --- | --- | --- |
| 1 | **Contracts.** Ownership table per module and item type in `field-ownership.ts`; every hold rule of 3.1 (including no raise of a numbered size after the first sale) with a list of reasons per record and `waits_for`; SKU-in-offer check; run role and `LAX_Run_Ref` derivation; `item_type` and `OBJ` stock-code kind (approved 2026-11-23, 10.3); `managed_in_zoho` error code. **Conventions (10.4):** artist, collection and maker registry types and rules (unique, never renamed or reused); `Collection_Code` hold; numbered plan fields and open ratio fields as separate types (rule 6); QR content builders (stock number only; `<SKU> \| ED ##/TOTAL`), never a URL; `formatEditionLabel` above 99 per the owners' answer. No wiring. | Pure tests cover every row of section 1, every hold in 3.1 and rules 1 to 6 of section 10; existing tests unchanged. The open-edition apportionment is not reimplemented: it comes from the collector-share PR (specified in 1.3) and is reused as is. |
| 2 | **Inbound print sync, dry run.** `Print_Products` reader (COQL), webhook route (own secret, rate limit, future `modifiedTime` refused, `modifiedTime` required; the artworks route gets the same), 15-minute incremental check and nightly pass, credit floor, outcome table, Last check view; `ZOHO_PRINT_CATALOGUE_MODE` (`off` / `dry_run` / `live`) and `ZOHO_PRINT_CATALOGUE_ALLOWLIST`, live path not reachable yet. **Conventions:** originals' intake reads `Collection_Code` and, in dry run, reports "would issue" for a blank `Reference_Stock_Code` instead of `missing_stock_code`, and a hold for a typed code on a new Product. Prerequisite: scope-health check confirms `Print_Products` scopes; sandbox confirms what function-based validation can do. | Sandbox dry run reports create, update, hold and skip outcomes for seeded main and companion runs and the stock codes LAX would issue; writes nothing. |
| 3 | **Migration script, flip and revert.** `zoho:catalogue-master-migrate` (dry run, apply, open conversion); `zoho:catalogue-master-revert`; live inbound print sync (register row, Edition_Ledgers creation for main and companion runs, Shop listing fields: numbered plan or open ratio, one size, one paper, frames, price, `Print_Group_ID`, `LAX_Run_Ref`, `LAX_*` limit fields, `LAX_Sync_State` and `LAX_Sync_Issue` write-back); hold store with LAX-side re-check hook (3.3); group trigger to `dry_run` shadow, then removed; close superseded deliveries; order mirror checks SKUs against the offer and writes `LAX_First_Sale`, `LAX_Allocated_*`, `LAX_Highest_Number_Allocated`, `Held_For_Collector`; existing open runs converted (4.2). **Conventions:** LAX issues the original's stock code live (`issue()` gets its first production caller), writes it back locked and retries a failed write-back; "Accept Zoho's" limited to legacy codes; registry backfill from codes already issued, with non-conforming ones reported. | Sandbox: freeze (group mirror to `dry_run`), final dry run, apply, verify (`matched` only), canary on an allow-list (off-list edits wait, nothing overwritten), live for all, revert and the step 5–9 re-mirror; whether validation rules fire on API writes recorded; apply and revert idempotent; a full live pass changes nothing; a hold clears from a LAX-side change; mirror badge reads correctly. |
| 4 | **Staff UX.** `SourcedField` "From Zoho" and "Open in Zoho" (with loading, empty and error states) on the LAX Shop prints listing (including the run form's collector / artist / LAX split, until now edited in Shop Admin; the apportionment is untouched), From Zoho record and Bid lot detail; the five "Edit in Zoho" buttons renamed and the pair recorded in `staff-design-standard.md`; `HoldCard` in `packages/staff-ui`, and `ConflictCard` and `CatalogueChanges` moved into the kit; API refusals; queue items; **gallery print sale** in the existing "Record a sale made outside the shop" dialog (new `gallery` value of `shop_sales_channel`, payment method and terminal reference, optional client, invoice and VAT as online, sales-list filter for reconciliation). **Conventions:** artist, collection and maker registry screens (Administrator adds; no rename); staff labels show `ED ##/TOTAL`; printable QR labels for stock codes (frame back, inventory tag, storage docs) and for editions (packing checklist), stock number or SKU and edition only. | Playwright: fields read-only (the split too, with "Held for the collector" and "Transferred to the collector" shown on open-run prints), button opens the record and its three states, `HoldCard` with several reasons and no accept button; gallery sale allocates a number, emits `shop.order.paid` and mirrors to Zoho in the sandbox, with and without a client; light, dark, 375 px. |
| 5 | **Bid items.** Inbound sync reads `Item_Type`, maker, `Materials` and category fields; register kind object and `LAX-OBJ` codes; `Restricted_Material` hold with clearance tied to the value; `LAX_Consignor` written from the consignor agreement, `Proposed_Consignor` shown as a suggestion when the agreement is attached; "Offer at auction" prefill with the category map; `LAX_Estimate` write-back. **Conventions:** `LAX-OBJ` codes from the maker registry (only once approved); consignment deal named with type Auction Consignment. | Sandbox: a watch goes from Zoho intake to a draft lot with prefilled fields, to sold and to unsold, with Status, `LAX_Listing` and `LAX_Consignor` correct at each step; a change of `Restricted_Material` after clearance holds it again. |

Docs (`docs/integrations/zoho.md`) are updated in the PR that changes each behaviour.

## 9. Open questions, with recommended defaults

1. **Who owns the print base price?** *Recommended: Zoho* (`Base_Price` on `Print_Products`), the
   catalogue price like `Unit_Price` on originals, one price per run (rule 8). LAX Shop sells at
   it; frame prices, delivery and the artist price floor (`print_price_floor_pence`) stay in LAX. The
   floor is written read-only to Zoho as `LAX_Price_Floor` (visible to the Print manager and
   Administrator profiles only) and a validation rule refuses a lower price; a hold is the backstop.
   Only those profiles may change the price; a change applies to new baskets without review in LAX
   (3.1). If the owner does not want the floor visible in Zoho, the price stays in LAX instead.
2. **Estimates and reserves: in LAX per sale?** *Recommended: yes.* They are decided per lot by the
   specialist and can differ between sales of the same item. Zoho shows the current one read-only in
   `LAX_Estimate`; the reserve is never sent to Zoho.
3. **First Bid categories?** *Recommended: Watches, Jewellery, Objects*, as in section 5. Handbags,
   wine and others later, each as a new `Item_Type` value and layout section.
4. **Do existing LAX Shop prints seed Zoho?** *Recommended: yes, once*, through the migration
   (`matched_fill`, `matched_open_convert` and `lax_only`), then never again.
5. **Do edition facts (signature, certificate, numbering) move to Zoho?** *Recommended: not in v1.*
   They carry a named confirmation and the certificate authority record in LAX; Zoho gets a read-only
   summary if wanted.
6. **Stock code for Bid items.** **Closed: approved by the owner on 2026-11-23**, as recommended:
   `LAX-OBJ-{WAT|JWL|OBJ}-{Maker_Code or GEN}-{YY}-{NNNN}`. A **new convention** in the family of the
   owners' locked rules (10.3); PR 5 may issue it.
7. **Who may clear a `Restricted_Material` hold?** *Recommended:* Administrator only, with a reason
   and a recent sign-in, as the existing gallery-sale reopen. The clearance is tied to the value it
   cleared.
8. **Collector share of open editions.** **Closed: owner decisions 2026-11-22.** Open editions do
   give the original's buyer (collector, `COL`) a share. Default 10 collector / 10 artist / 4 LAX in
   their own `Open_Ratio_*` fields, editable per run. Prints are apportioned cumulatively by largest
   shortfall (ties collector, artist, LAX), never taken back. Before the original sells, the
   collector's prints are held by LAX (`Held_For_Collector`); when it sells, held prints not yet sold
   transfer to the collector and held prints already sold stay LAX's. Details in 1.3.
9. **When is the edition number assigned?** Owners' rule 6 says at print fulfilment; LAX fixes the number at
   payment and allows a swap until packing. *Recommended:* reserved at payment, final at the packing
   check, where the `ED ##/TOTAL` identifier and QR are produced.
10. **Smaller convention details.** YY for a work acquired in an earlier year (*recommended:* the
    registration year, as the code does); the final size list (A4 to A1 today); the `ED` form for runs
    over 99, proofs (`AP`, `PP`, `HC`, `BAT`) and open-edition prints; whether the deal-name ` +N`
    suffix and the reference fallback for works without a stock code are acceptable.
11. **Retiring `Status` as a shared field.** *Recommended: a later phase*, after this design is live:
    LAX stops writing `Status`, and Zoho reports read `LAX_Listing` (or a Zoho workflow derives
    `Status` from it). That removes the one exception to rule 1 and the "Zoho Status" conflict type,
    at the cost of changing Zoho reports and views. Not part of PRs 1 to 5.
12. **Companion run reference.** *Recommended:* `LAX_Run_Ref` = `<Print_Group_ID>-<SIZE>-<PAPER>`
    (1.3), derived, no new number, consistent with the SKU (rule 5). The owners' conventions do not
    name companion runs; confirm before PR 3.

**Closed by the owner on 2026-11-22 (decisions on the independent review's findings B1 to B6):**

- **Multi-size editions (B1).** Closed: one print edition is one physical specification (one size,
  one paper, one price; frames chosen at checkout). Another size is a companion run. No multi-size
  editions, no per-variant price.
- **Plan fields for open editions (B2).** Closed: `*_Allocation` and `Total_Edition_Quantity` are for
  numbered runs only; open runs use `Open_Ratio_*` (default 10 / 10 / 4); the migration converts open
  groups explicitly.
- **Do held prints ever go to the collector (B3)?** Closed: yes, the ones not yet sold when the
  original sells; sold ones stay LAX's.
- **Who owns the consignor (B4)?** Closed: LAX, written to Zoho read-only as `LAX_Consignor`; a
  Zoho-entered consignor is only a proposal.
- **May a numbered edition grow (B6)?** Closed: not after its first sale.

## 10. Owners' ID conventions: coverage

The owners' "ID Logic & Naming Conventions" are locked. This section checks each rule against the
code as it is today (file and line on this branch's base), says whether it fully matches, and states
the exact gap. Every gap is an item in the PR plan (section 8) or, for rules 7 to 10 outside the catalogue
flip, in [ID conventions outside the catalogue flip](id-conventions-outside-catalogue.md); the ones
that need an owner decision are in section 9.

### 10.1 Rule by rule

| # | Rule (owners' wording, short) | Where the code implements it today | Matches? | Gap |
| --- | --- | --- | --- | --- |
| 1 | **Artist code**: 2 to 3 letters, unique. | `ARTIST_CODE_PATTERN` and `assertSeries` in `packages/artwork-register-contracts/src/stock-code.ts:30`, `:86` (checked only when LAX issues a code; reading is lenient, `:24`). Zoho `Artists.Artist_Code1` / `Artist_Code2` read by `apps/worker/src/integrations/zoho/artwork/coql.ts:16` and resolved in `apps/worker/src/integrations/zoho/artwork/assess-product.ts:49`. Unique only on `shop_artist.zoho_artist_code` (`packages/db/src/schema/shop-commerce.ts:291`, `:299`). | Partly | No registry: the code lives in two free-text Zoho fields with no uniqueness, and `artwork_register.artist_code` is a plain copy (`packages/db/src/schema/artwork-register.ts:35`). Drift is already detected as the `artist_code_differs_from_stock_code` gap (`assess-product.ts:93`), not prevented. Legacy codes outside 2 to 3 letters are read and flagged (`non_standard_code_parts`, `stock-code.ts:101`). |
| 2 | **Collection code**: 2 to 4 characters, unique within the artist. | `COLLECTION_CODE_PATTERN` in `stock-code.ts:31`, checked by `assertSeries` (`:86`) when LAX issues. The repository takes it as free input (`IssueRegisterEntry.collectionCode`, `packages/persistence/src/repositories/artwork-register/drizzle-artwork-register.repository.ts:152`). | Partly | No registry anywhere (no table, no Zoho field): a collection exists only as a segment inside codes already issued. "Unique within artist" is not enforceable because nothing lists an artist's collections or their names. |
| 3 | **Original stock number** `LAX-ORI-<ART>-<COL>-<YY>-<####>`; YY = year registered/acquired; `####` sequential within artist + collection; QR content = stock number only; QR labels on frame back, inventory tag, packing checklist, storage docs. | Shape and parse: `STOCK_CODE_PATTERN`, `formatStockCode`, `nextStockCode` in `stock-code.ts:25`, `:109`, `:126` ("LAX issues numbers; Zoho never does", `:12`). Issuing: `issue()` in `drizzle-artwork-register.repository.ts:152` with a per-series advisory lock (`:264`), highest-number scan across years (`:269`) and YY = London calendar year at issue (`:1128`). | Partly | (a) **Nothing in production calls `issue()` for an original**: the only callers are tests. Originals come in from Zoho with `Reference_Stock_Code` already typed by staff (`apps/worker/src/integrations/zoho/artwork/to-catalogue-product.ts:70`); a blank code is a `missing_stock_code` skip (`assess-product.ts:15`). So today Zoho staff, not LAX, choose the number. (b) The stock-code conflict offers "Accept Zoho's" (section 3.1), which lets a Zoho value replace LAX's. (c) YY is always the registration year; "acquired" is not supported (recommended: keep registration year, section 9). (d) **No QR or label for stock codes exists.** The only QR code in LAX Admin encodes a short marketing URL for a sale or lot (`apps/web/src/components/admin/qr-code/admin-sale-lot-qr-print-button.tsx:158`); it must not be reused, since the rule forbids URLs. |
| 4 | **Print group ID** `LAX-PRT-<ART>-<COL>-<YY>-<####>`, mirroring the original. | `printCodeForOriginal` in `stock-code.ts:141`; issued by `issuePrintGroup` (`drizzle-artwork-register.repository.ts:191`) from the mirror (`apps/worker/src/integrations/zoho/fulfilment/print-group-mirror.ts:114`). Legacy `PRI` is read as a print, never issued (`stock-code.ts:20`). | Yes | Edge only: `printCodeForOriginal` re-validates the parts (`formatStockCode` → `assertSeries`), so an original with a legacy non-conforming artist or collection code cannot get a print group. The migration reports it as `blocked` (4.2); the fix is the owners' re-code decision, not a code change. |
| 5 | **Print SKU** `<PRINTGROUP>-<SIZE>-<PAPER>-<FRAME>-<ALLOC>`; SIZE `A4/A3/A2/A1` (or final list), PAPER `COT/BAR/HAH/MUN`, FRAME `UNF/FRB/FRW/FRN`, ALLOC `ART/COL/LAX`. | `buildPrintSku`, `parsePrintSku` and the code lists in `packages/artwork-register-contracts/src/print-sku.ts:11` to `:83`; holder mapping `original_buyer_entitlement → COL`, `artist → ART`, `lax → LAX` in `apps/worker/src/integrations/zoho/fulfilment/plan-order.ts:31`. | Yes | The size list is still "A4 to A1 or final list": confirm with the owners (section 9). Nothing checks a SKU against what the group offers yet (section 1.5, PR 1). |
| 6 | **Edition identifier** `ED <##>/<TOTAL>` at fulfilment; QR content `<SKU> \| ED 07/25`; number assigned at print fulfilment; QR holds the ID only, never URLs. | `formatEditionLabel` in `print-sku.ts:90` gives `ED 07/25`; used for the Zoho fulfilment mirror by `editionAssigned` (`plan-order.ts:93`). | Partly | (a) No QR content is built: `parcelPrints` (`plan-order.ts:105`) joins SKU and edition with a space (`<SKU> ED 07/25`), not `<SKU> \| ED 07/25`. (b) Staff and pack screens use `printLabel` (`packages/shop-domain/src/edition-run.ts:362`): `7/24`, `AP 2/3`, `OE-0021`, not `ED 07/24`. (c) `shop_edition.label_code` is free text (seeded as initials plus stock ref, `apps/shop-api/src/infrastructure/seed/edition-runs-seed.ts:245`), not the convention. (d) `formatEditionLabel` returns null above 99 (runs of 100+ fall back to the shop label). (e) **Timing:** numbered prints are created with their numbers when the run is made and the buyer's number is fixed at payment, changeable by a print swap until packing (`apps/shop-api/src/application/print-fulfilment/swap-print.service.ts`); the rule says the number is assigned at fulfilment. (f) Proofs and open editions have no identifier in the conventions. |
| 7 | **Deal name** `<Client Surname/Entity> — <Artist Code> — <Artwork Stock No> — <Deal Type> — <YYYY-MM>`; types Acquisition, Part-Exchange, Print Order, Commission / Placement, Auction Consignment. | `formatDealName` and `DEAL_TYPES` in `packages/artwork-register-contracts/src/naming.ts:14`, `:112`; facts from `apps/worker/src/integrations/crm/crm-deal-naming-reader.ts`; called in `apps/worker/src/integrations/crm/crm-event-mappers.ts:148` (`dealNameFor`) for a won lot (`:403`, Acquisition) and a paid shop order (`:565`, Acquisition or Print Order). | Partly | (a) Entity names are never used: the mapper passes only `personName` to `clientLabel` (`crm-event-mappers.ts:156`), so an organisation client gets a person's surname or nothing. (b) When the work has no stock code, the artist code is dropped and the lot or order reference stands in for the stock number (`naming.ts:113` to `:115`). (c) A multi-work order adds ` +N` (`naming.ts:116`), an extension the rule does not define. (d) Part-Exchange, Commission / Placement and Auction Consignment have no producer: no flow names a deal with them (a Bid consignment, section 2.4, would be Auction Consignment). |
| 8 | **Document name** `<Doc Type> — <Client> — <Stock/SKU> — <Date YYYY-MM-DD>`; nine doc types. | `formatDocumentName`, `formatDocumentFileName`, `DOCUMENT_TYPES` in `naming.ts:23`, `:139`, `:158`. Only caller: the shop paid invoice, `apps/shop-api/src/application/order-invoice.ts:145`. | Partly | (a) The third part is the shop **order reference**, not a stock code or SKU. (b) The other eight document types have no caller; private-sale invoices and certificates are named elsewhere without the formatter. |
| 9 | **Storage instruction** `STO-<YY>-<####> — <Stock No> — <Action>`; ADD / REMOVE / MOVE / RELEASE. | Moves of originals: `artwork_location_move` (`packages/db/src/schema/artwork-location.ts:56`), `LocationMove` and `planLocationMove` in `packages/artwork-register-contracts/src/stock-location.ts:45`, `:147`. Prints: free-text `shop_edition.storage_location` and `shop_edition_stock_batch` (`packages/db/src/schema/shop-commerce.ts:507`, `:691`). | No | No `STO` number, no sequence and no action: every row is an implicit MOVE (the first move doubles as ADD); REMOVE and RELEASE are not modelled; prints have no move history at all. |
| 10 | **Printing job** `PRN-<YY>-<####> — <SKU> — <Action>`; PRINT / REPRINT / QC / FRAME. | Nearest things: open-run stock batches (`shop_edition_stock_batch`, `shop-commerce.ts:691`), framing tasks per order line (`shop_framing_task`, `packages/db/src/schema/shop-framing.ts:147`), Zoho `Framing_Jobs` from the mirror, and Zoho's own QC steps. | No | No `PRN` job, number or action list. Printing and reprints are not recorded as jobs; QC lives only in Zoho; FRAME exists as a task without the convention's ID. |

### 10.2 What the catalogue-master design now says, to match the conventions

- **The stock code is issued only by LAX.** When a Product arrives from Zoho with a blank
  `Reference_Stock_Code`, LAX issues the next number for the artist and collection and writes it back
  (flow 2.1). Zoho shows it locked (field permission, section 6). A code already typed in Zoho before
  the switch is read as today (legacy). After the switch, a non-blank code on a **new** Product is a
  hold ("Leave the stock code blank. LAX issues it."), and the stock-code conflict card keeps only
  **Keep LAX's**; "Accept Zoho's" stays only for entries whose code came from Zoho before the switch.
- **Registries: LAX owns both the artist-code and collection-code registries** (recommended). Reasons:
  the codes are parts of identity codes only LAX issues, so uniqueness has to be checked in the same
  transaction that issues the number (`lockSeries`); a code can never change once a number is issued
  under it, which Zoho cannot enforce on a text field; Zoho today holds two unvalidated artist-code
  fields and LAX already has to report drift. In practice: a small LAX Admin registry (artist code ↔
  Zoho `Artists` record; collection code and name per artist), Administrator-only to add, never
  renamed or reused. Zoho shows the artist code read-only in `Artist_Code1` (written by LAX;
  `Artist_Code2` retired) and picks the collection in a **NEW** `Collection_Code` picklist on
  `Products` whose values are the registry's codes; an unknown value is a hold. The choice of which
  collection a work belongs to stays Zoho's (a catalogue fact), constrained by LAX's list, the same
  pattern as `Print_Size`. `Maker_Code` for Bid items follows the same rule (LAX registry, Zoho
  picklist).
- **Print group ID mirrors the original** (rule 4): `Print_Group_ID` is always
  `printCodeForOriginal(original's stock code)`; staff never type it (section 1.3, unchanged).
- **ALLOC is whose print it is.** `COL` = an edition held for the **original's buyer (collector)**
  (`original_buyer_entitlement`); `ART` = the artist's; `LAX` = LAX's. It is fixed per edition by
  LAX's allocation, never chosen in Zoho. The LAX standard run is 24 numbered prints split **10
  collector (`COL`) / 10 artist (`ART`) / 4 LAX (`LAX`)** (`LAX_STANDARD_ALLOCATION`,
  `packages/shop-domain/src/edition-run.ts:63`), which is Zoho's `Collector_Allocation` /
  `Artist_Allocation` / `LAX_Allocation` on the group. A custom numbered run uses the same three
  holders with other counts. These counts are numbered-only (rule 6).
- **Open editions.** An open run has no numbered holders. LAX models it today as an artist / LAX
  split (`OpenSplit = { artistPct, laxPct }`, `edition-run.ts:28`). By the owner decisions of
  2026-11-22 (question 9.8, closed) an open edition also gives the collector a share: the same three
  holders, default ratio 10 / 10 / 4 in the separate `Open_Ratio_*` fields, editable per run, with
  prints apportioned cumulatively (1.3). Open-edition SKUs therefore use `COL`, `ART` or `LAX`; before
  the original sells, the collector's prints are held by LAX; one LAX sells while held carries `LAX`,
  and the unsold ones transfer to `COL` when the original sells (1.3).
- **Edition number timing.** Section 2.2 says "LAX allocates the edition number" at payment. To
  match owners' rule 6, read it as: LAX **reserves** the number at payment and it becomes **final at
  fulfilment** (the packing check, where a swap can still change it); the `ED ##/TOTAL` identifier and
  its QR are produced at that point. Open question 9.9.

### 10.3 Bid item code (new convention, approved by the owner on 2026-11-23)

The locked conventions cover originals and prints only. For Bid items (watches, jewellery, objects)
this design adds, in the same family:

`LAX-OBJ-<CAT>-<MAKER>-<YY>-<####>`, for example `LAX-OBJ-WAT-GEN-26-0001`.

- `OBJ` takes the place of `ORI` / `PRT`. `CAT` (`WAT`, `JWL`, `OBJ`) takes the artist slot and fits
  its 2 to 3 letter shape; `MAKER` takes the collection slot (2 to 4 characters from the LAX maker
  registry, `GEN` when there is none).
- `YY` is the registration year; `####` runs per category and maker across years, as rule 3.
- QR content is the stock number only, as rule 3; deal type for a consignment is Auction
  Consignment (rule 7).
- **This is a new convention, not one of the owners' ten.** The owner approved it on 2026-11-23
  (open question 9.6, closed).

### 10.4 Where the gaps go

| Gap | PR (section 8) |
| --- | --- |
| Artist-code and collection-code registries; `Collection_Code` hold; `OBJ` kind (approved 2026-11-23); numbered plan fields and open ratio fields (rule 6; open-edition collector share, 9.8); `ED` label above 99 decision; QR content builders (`<stock no>`, `<SKU> \| ED ##/TOTAL`) as pure functions | 1 |
| LAX issues the original's stock code on a blank Zoho code; non-blank new code is a hold; "Accept Zoho's" limited to legacy codes | 2 (dry run) and 3 (live) |
| Registry screens in LAX Admin; staff labels show `ED ##/TOTAL`; QR labels for stock codes and editions (frame back, inventory tag, packing checklist, storage docs) | 4 |
| Bid item `LAX-OBJ` codes and maker registry; Auction Consignment deal name | 5 |
| Deal names with entity clients and all five deal types; document names with stock code or SKU and all nine document types; `STO` storage instructions with actions; `PRN` printing jobs with actions | Not in this design: [ID conventions outside the catalogue flip](id-conventions-outside-catalogue.md) |
