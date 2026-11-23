# Open editions: collector share

Owner decision, 2026-11-22: open editions get the same three-way allocation as limited editions,
**10 artist / 10 collector / 4 LAX** for every 24 prints, editable per run by staff. "Collector" is
the buyer of the original, the same party limited editions call "Buyer of the original"
(`original_buyer_entitlement`, Zoho print SKU `ALLOC` code `COL`).

## Rules

Revised 2026-11-22 to match the catalogue design ([#1574](zoho-catalogue-master.md) §1.3,
§1.4): prints are apportioned cumulatively, held prints transfer to the collector when the
original sells, and Zoho gets the ratio and the held count in their own fields.

1. **Ratio, not percent.** An open run stores a ratio of whole numbers `{ buyer, artist, lax }`, each
   0 or more, with a total above 0. The default is `10 / 10 / 4` (collector / artist / LAX). Staff
   can set another ratio on the run at any time; it governs new prints only. One physical
   specification per run (one size, one paper, `shop_artwork.print_size` / `print_paper`): a batch
   never carries its own.
2. **Apportioned cumulatively, not batch by batch.** A batch is only "how many". LAX keeps a
   running total per holder for the run's current **ratio period** (the batches added since the
   ratio last changed; `shop_artwork.open_ratio_period`, `shop_edition_stock_batch.ratio_period`).
   Each new print, one at a time, goes to the holder with the **largest shortfall**,
   `part × n − sum × given` compared exactly as integers (n is the period's running total including
   this print). **Ties go collector, then artist, then LAX.** A holder with part 0 never gets a
   print. A print once given is never taken back. So any split of n prints into batches gives the
   same holders, and every running total stays less than one print from its exact share (unit test
   over a grid of ratios; at 10 / 10 / 4 the largest gap is two thirds of a print).
   - 10 / 10 / 4, prints 1 to 24: C A L C A C A C A L C A C A L C A C A C A L C A; running totals
     after 1, 2, 3, 5, 10 and 24 prints: 1/0/0, 1/1/0, 1/1/1, 2/2/1, 4/4/2, 10/10/4. Ten batches of
     one give exactly what one batch of ten gives. (#1574 lists the letters with prints 10 and 11
     swapped; the rule and its totals give print 10 to LAX.)
   - The collector's running total counts the prints LAX holds for them and those later
     transferred, so the ratio is honoured while the original is unsold.
   - **A ratio change starts a new period**: totals restart from zero, prints already made keep
     their holder. Saving the same ratio again starts nothing.
   - LAX Admin shows who the next prints will go to (the same function, from the period's totals
     in the run detail) before staff confirm; nobody types the split.
3. **Held for the collector until the original sells.** While the run has no linked original with
   an assigned sale, the collector's prints are created as **LAX prints marked "held for the
   collector"** (`shop_edition.held_for_buyer`): owned by LAX, `ALLOC` `LAX`, on sale with LAX's
   other prints. LAX may sell them while held (proceeds to LAX). Once the original is sold, new
   collector prints are the buyer's as they are made, never put on sale by LAX.
   - **When the original sells** (`assignOriginalSaleInTransaction`, the step that gives the buyer
     their numbered prints), in the same transaction (`collector-transfer.ts`, decided by
     `planCollectorTransfer` in the shop domain):
     - the sale first locks the original's and its runs' `shop_artwork` rows, in id order: the
       lock Add prints takes on a run and Create prints takes on the original before they make
       prints. A batch added at the same moment either commits first, and its held prints are
       transferred with the others, or waits and finds the sale assigned, and gives the collector
       their part directly. Then the held prints are locked;
     - every held print **not sold and not in an order** transfers to the collector: allocation
       `original_buyer_entitlement`, owner the buyer, `not_authorised` (the collector offers it
       through sale authority), hold ended (`collector_hold_ended_at`);
     - every held print **sold** stays LAX's, hold ended;
     - a held print **in an unpaid order** (reserved in a checkout, or held for an order) is not
       sold, so it stays held. When that order is released (the checkout expires, is cancelled or
       fails; the hold is released or expires) it transfers to the collector; when it is paid it
       stays LAX's. `settleCollectorHoldsForPrints` does this in the release and payment
       transactions, after the print's state changes;
     - one audit row per run each time prints move (`transfer_held_prints_to_collector`, with the
       stock references transferred, kept and still awaiting an order) and
       `shop.editions.allocated` so Zoho's counts follow;
     - idempotent: only prints still marked held are read; transferring or keeping clears the
       mark and a print still in its order is left as it was, so a replayed sale, a second run or
       a second release changes and audits nothing.
   - LAX Admin's stock card shows "Held for the collector" (LAX's until the original sells) and,
     after the sale, "Transferred to the collector".
4. **One mapping to the SKU.** `packages/artwork-register-contracts` owns
   `printAllocationCode(allocation)`: `original_buyer_entitlement → COL`, `artist → ART`,
   `lax → LAX`. The Zoho fulfilment planner uses it. A held print has `allocation = 'lax'`, so it is
   `LAX` everywhere: SKU, print group counts, payout. Payout already follows the print's owner party:
   LAX-owned prints create no payout line; collector and artist prints do.
5. **Existing runs keep working.** Migration 0410 copies each open run's `open_default_artist_pct`
   into the ratio as `artist = pct, buyer = 0, lax = 100 − pct` (for example 50 % → `0 / 50 / 50`).
   Their collector part stays 0: nothing changes silently, no print already made changes holder,
   and a collector share starts only if staff set one (a new ratio period). Their existing batches
   are ratio period 0, so new prints are apportioned with that history: a run whose old per-batch
   rounding left one holder ahead gives the next prints to the other until the totals are back on
   the ratio (the Add prints dialog shows this before staff confirm). Old order snapshots that carry
   `defaultSplit` are read back as the same ratio.
6. **The release before stays able to read new data.** Every open run saved by this release still
   writes `open_default_artist_pct`: the artist's share of the ratio, rounded, with the collector's
   part folded into LAX's (`10 / 10 / 4` → 42 %, the same value the rollback computes). Order
   snapshots of an open run carry `defaultSplit` next to `ratio` (snapshot version 1 unchanged);
   this release reads the ratio, the release before reads the percent. So during the deploy
   overlap and after a code rollback, run detail, the editor, Add prints, order lines and the LAX
   Account portfolio keep working.
7. **Zoho stays in step.** Adding a batch, saving a run whose size or split changed (an open run's
   ratio included) and the transfer on the original's sale append `shop.editions.allocated` for
   the artwork, which re-runs the print group mirror:
   - `Print_Products`: an open run's ratio goes to **`Open_Ratio_Collector` / `Open_Ratio_Artist` /
     `Open_Ratio_LAX`** (parts, not counts). The `*_Allocation` fields stay the numbered run's plan
     only: for an open run they are no longer written (left as Zoho holds them; the catalogue
     migration blanks them, #1574 §4.2).
   - `Edition_Ledgers`: **`Held_For_Collector`**, the prints held for the collector and not yet
     sold, a separate count from LAX's own; 0 once the original has sold. The order mirror keeps
     it current when LAX sells a held print (`ledgerCounts`). A held print LAX sold counts in
     `Assigned_To_LAX`.
   - The new Zoho fields are read and written only with `ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS=on`,
     set once the Zoho admin has created them (#1574 §5); until then the mirror works as before.
   - The worker reads `shop_artwork.open_ratio_*` / `open_default_artist_pct` and
     `shop_edition.held_for_buyer` / `listing_status` through column-level grants
     (`WORKER_SHOP_PRINT_GROUP_READ_COLUMNS`, `WORKER_SHOP_ORDER_FULFILMENT_READ_COLUMNS`), applied
     by `db:roles`.

## Form (LAX Admin run step and run editor)

The open edition uses the same "Who holds the prints" rows as a custom limited run (same component,
labels "Buyer of the original", "Artist", "LAX", same input sizes and progress bars), with:

- legend **Who holds new prints**, description "New prints are shared out by this ratio across
  every batch, so the running totals follow it whatever the batch sizes. Changing it starts the
  count again and leaves prints already added as they are.";
- the total line reads "Per 24 prints" (the ratio's total) instead of "24 of 24 allocated";
- buyer row hint: "No linked original: LAX holds these prints" when none is linked (not an error,
  unlike a limited run, because the part is held rather than refused), "Held by LAX until the
  original sells" when linked but not sold, nothing once sold;
- a notice when the buyer part is 0 on a run being edited: "The buyer of the original gets no prints
  from new batches." This is how a migrated run shows (`0 / 50 / 50`);
- in the editor the ratio stays editable once stock is on sale (the type of run is then fixed and
  its radios disabled); saving a different ratio starts a new ratio period and never replans or
  moves prints;
- the first-batch summary names every owner: "20 prints: 9 buyer of the original (held by LAX until
  the original sells), 8 artist, 3 LAX. Stock references OE-0001 to OE-0020."

States: empty (default `10 / 10 / 4`), error, open edition without a linked original, with a linked
unsold original, with a sold original.

Errors (one key, `openRatio`, inline on the fieldset and in the form's error summary, like
`allocation`): "Enter whole numbers of prints, 0 or more" and "The ratio needs at least 1 print in
total".

**Add prints** asks only how many (1 to 500), whether they are printed and where printed stock is
kept. Below the count, "Who holds them" shows the apportionment the API will make, from the
period's totals in the run detail, with the buyer hint above ("10 prints: 4 buyer of the original
(held by LAX until the original sells), 4 artist, 2 LAX. Stock references OE-0041 to OE-0050.").
With two or more errors the dialog also lists them in its own error summary; one error shows
inline only. The stock card adds "Held for the collector" and "Transferred to the collector" to
its figures when there are any, and the batches table's "Collector's part" column says how the
collector's part was held when each batch was added.

## Data

Migration `0410_open_edition_collector_share` (additive, rollback `0410_rollback.sql`):

- `shop_artwork`: `open_ratio_buyer`, `open_ratio_artist`, `open_ratio_lax` (integer, null except
  on open runs). Backfilled from `open_default_artist_pct`, which is kept and still written from
  the ratio (rule 6) for the release before and the rollback. `shop_artwork_run_open_ck` now
  requires the ratio on open runs instead of the percent. `open_ratio_period` (integer, default 0):
  how many times the ratio changed.
- `shop_edition_stock_batch`: `buyer_count` and `held_for_buyer_count` (integer, default 0); the
  split check becomes `artist + buyer + lax = quantity` with `held_for_buyer_count <= lax_count`.
  `ratio_period` (integer, default 0): the period the batch was apportioned in. A batch's counts
  record how it was apportioned and are never changed by the transfer.
- `shop_edition`: `held_for_buyer` (boolean, default false), true only on LAX prints while their
  hold lasts; `collector_hold_ended_at` (timestamptz), set when the original sold and the hold
  ended. The check: a held print is LAX's with its hold open; an ended hold left the print with the
  collector or LAX.

No new tables. The worker's column-level SELECT grants gain the ratio and held columns
(`migrate-roles.ts`, applied by `db:roles` after the migration; the role contract tests check
them). Constant defaults are metadata-only in Postgres 11+.

## API

- `POST /admin/v1/artworks` and `PUT …/run`: open runs take `{ type: "open", ratio }`; the old
  `{ type: "open", defaultArtistPct }` is still accepted and read as `0 / pct / 100 − pct`. The run
  input is one flat object schema at runtime (typed as the union): shop-api validates with
  `removeAdditional: "all"`, which stripped every union member but the first to `{ type }`, so
  custom and open runs were refused with 400 before this change.
- `POST …/stock-batches` takes `{ quantity, custody, storageLocation? }`; the ratio apportions it.
  The split LAX Admin sent before (`buyerCount` / `artistCount` / `laxCount`) is still accepted
  during the deploy and read as its total; both together are refused (409). The response reports
  `buyerCount`, `artistCount`, `laxCount` and `heldForBuyerCount`.
- The open stock in the run detail adds `collectorKnown`, `heldForCollector`,
  `transferredToCollector` and `periodTotals` (the current period's running totals), and each
  batch reports `buyerCount` and `heldForBuyerCount`.
- Changing the ratio of an open run never removes or replans its prints.
