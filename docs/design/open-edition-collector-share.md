# Open editions: collector share

Owner decision, 2026-11-22: open editions get the same three-way allocation as limited editions,
**10 artist / 10 collector / 4 LAX** for every 24 prints, editable per run by staff. "Collector" is
the buyer of the original, the same party limited editions call "Buyer of the original"
(`original_buyer_entitlement`, Zoho print SKU `ALLOC` code `COL`).

## Rules

1. **Ratio, not percent.** An open run stores a ratio of whole numbers `{ buyer, artist, lax }`, each
   0 or more, with a total above 0. The default is `10 / 10 / 4`. Staff can set another ratio on the
   run at any time; it governs new batches only.
2. **Each batch is divided by the ratio** with largest-remainder rounding, so the parts always add up
   to the batch size N:
   - each owner first gets `floor(N × part / total)`;
   - the prints left over (fewer than three) go one each to the owners with the largest remainders
     (`N × part mod total`, compared as integers, so there is no floating-point drift);
   - **ties go collector, then artist, then LAX.** Collector first matches the numbering of limited
     runs (buyers first). Artist before LAX keeps the old two-way rounding exactly: the previous
     `Math.round(N × artist% / 100)` gave a half print to the artist, and largest remainder with
     the same tie order gives the same result for every N, so migrated runs keep splitting the same
     way (tested).
   - Examples at 10 / 10 / 4: 24 → 10 / 10 / 4, 1 → 1 / 0 / 0, 5 → 2 / 2 / 1, 10 → 4 / 4 / 2.
3. **No collector yet.** While the run has no linked original with an assigned sale (a sale on
   lax.art that has reached `assigned`), the collector part of each new batch is created as **LAX
   prints marked "held for the collector"** (`shop_edition.held_for_buyer`). Once the original
   is sold, new batches create collector prints owned by the buyer of the original. Earlier batches
   are never moved: prints held by LAX stay LAX's.
   - Held prints are LAX stock: owned by LAX, `ALLOC` `LAX`, put on sale with LAX's other prints
     when the batch is added. The mark only records why LAX holds them, for reporting and for the
     stock table. (To confirm with the owner: whether held prints should instead stay off sale.)
   - Collector prints are never put on sale by LAX; the collector offers them through sale
     authority, like the buyer prints of a limited run.
   - The server decides at the moment the batch is added. LAX Admin shows the same wording from
     the stock's `collectorKnown` flag so staff see what will happen before they confirm.
4. **One mapping to the SKU.** `packages/artwork-register-contracts` owns
   `printAllocationCode(allocation)`: `original_buyer_entitlement → COL`, `artist → ART`,
   `lax → LAX`. The Zoho fulfilment planner uses it. A held print has `allocation = 'lax'`, so it is
   `LAX` everywhere: SKU, print group counts, payout. Payout already follows the print's owner party:
   LAX-owned prints create no payout line; collector and artist prints do.
5. **Existing runs keep working.** Migration 0409 copies each open run's `open_default_artist_pct`
   into the ratio as `artist = pct, buyer = 0, lax = 100 − pct` (for example 50 % → `0 / 50 / 50`).
   Because of the tie order above, their batches split exactly as before. Nothing is reduced or
   renamed, so staff see the same numbers they chose. Old order snapshots that carry
   `defaultSplit` are read back as the same ratio.
6. **The release before stays able to read new data.** Every open run saved by this release still
   writes `open_default_artist_pct`: the artist's share of the ratio, rounded, with the collector's
   part folded into LAX's (`10 / 10 / 4` → 42 %, the same value the rollback computes). Order
   snapshots of an open run carry `defaultSplit` next to `ratio` (snapshot version 1 unchanged);
   this release reads the ratio, the release before reads the percent. So during the deploy
   overlap and after a code rollback, run detail, the editor, Add prints, order lines and the LAX
   Account portfolio keep working.
7. **Zoho stays in step.** Adding a batch, and saving a run whose size or split changed (an open
   run's ratio included), appends `shop.editions.allocated` for the artwork, which re-runs the print
   group mirror, so `Total_Edition_Quantity` and `Collector_Allocation` / `Artist_Allocation` /
   `LAX_Allocation` are re-read from the prints' buckets.

## Form (LAX Admin run step and run editor)

The open edition uses the same "Who holds the prints" rows as a custom limited run (same component,
labels "Buyer of the original", "Artist", "LAX", same input sizes and progress bars), with:

- legend **Who holds new prints**, description "A ratio applied to every batch of new stock.";
- the total line reads "Per 24 prints" (the ratio's total) instead of "24 of 24 allocated";
- buyer row hint: "No linked original: LAX holds these prints" when none is linked (not an error,
  unlike a limited run, because the part is held rather than refused), "Held by LAX until the
  original sells" when linked but not sold, nothing once sold;
- a notice when the buyer part is 0 on a run being edited: "The buyer of the original gets no prints
  from new batches." This is how a migrated run shows (`0 / 50 / 50`);
- in the editor the ratio stays editable once stock is on sale (the type of run is then fixed and
  its radios disabled); saving it never replans or moves prints;
- the first-batch summary names every owner: "20 prints: 9 buyer of the original (held by LAX until
  the original sells), 8 artist, 3 LAX. Stock references OE-0001 to OE-0020."

States: empty (default `10 / 10 / 4`), error, open edition without a linked original, with a linked
unsold original, with a sold original.

Errors (one key, `openRatio`, inline on the fieldset and in the form's error summary, like
`allocation`): "Enter whole numbers of prints, 0 or more" and "The ratio needs at least 1 print in
total". The "Add prints" dialog uses the same rows for the batch (proposed from the ratio, then
editable), a live "10 of 10 split" total, and "The buyer's, artist's and LAX's prints must add up
to N". With two or more errors the dialog also lists them in its own error summary; one error shows inline only.

## Data

Migration `0409_open_edition_collector_share` (additive, rollback `0409_rollback.sql`):

- `shop_artwork`: `open_ratio_buyer`, `open_ratio_artist`, `open_ratio_lax` (integer, null except
  on open runs). Backfilled from `open_default_artist_pct`, which is kept and still written from
  the ratio (rule 6) for the release before and the rollback. `shop_artwork_run_open_ck` now requires the ratio on open
  runs instead of the percent.
- `shop_edition_stock_batch`: `buyer_count` and `held_for_buyer_count` (integer, default 0); the
  split check becomes `artist + buyer + lax = quantity` with `held_for_buyer_count <= lax_count`.
- `shop_edition`: `held_for_buyer` (boolean, default false), only ever true on LAX prints.

No new tables, so no new grants. Constant defaults are metadata-only in Postgres 11+.

## API

- `POST /admin/v1/artworks` and `PUT …/run`: open runs take `{ type: "open", ratio }`; the old
  `{ type: "open", defaultArtistPct }` is still accepted and read as `0 / pct / 100 − pct`. The run
  input is one flat object schema at runtime (typed as the union): shop-api validates with
  `removeAdditional: "all"`, which stripped every union member but the first to `{ type }`, so
  custom and open runs were refused with 400 before this change.
- `POST …/stock-batches` takes an optional `buyerCount` (default 0). The response adds `buyerCount`
  and `heldForBuyerCount`.
- The open stock in the run detail adds `collectorKnown`, and each batch reports `buyerCount` and
  `heldForBuyerCount`.
- Changing the ratio of an open run never removes or replans its prints.
