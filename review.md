Verdict: SHIP

# Review: PR #1617, LAX Admin: fresh Zoho last edited time and no stray None under Year

- Bugs:
  - On the From Zoho record (`/from-zoho/[registerId]`), "Zoho last edited" shows a time from before the latest Zoho edit.
  - Under Year, a missing year reads "None" in copied text and to screen readers.
- Head reviewed: `7ca85b12` on `fix/lax-admin-zoho-edited-and-none`. Base is `main`, and I diffed against merge base `58fb1d22`. The diff is the same 5 files the PR lists.
- I reviewed this independently. I found the root causes myself, ran every gate myself and took my own screenshots. Nothing on the PR branch was changed.

## Findings

1. **Verified: the stale "Zoho last edited" is fixed where it starts, in the worker sync.**
   - Where the time comes from:
     - The header (`from-zoho-record.client.tsx:206-208`) shows `detail.zohoModifiedAt`.
     - shop-api passes that through unchanged as `iso(entry.zohoModifiedAt)` (`artwork-register-review.service.ts:377`).
     - The page reads `cookies()`, so it is dynamic and nothing caches it.
     - The only writer for a Zoho edit is `applyZohoChange` (`drizzle-artwork-register.repository.ts:346-389`, which sets `zohoModifiedAt: change.modifiedAt` at :364).
   - The cause:
     - `decideArtworkOutcome` (`decide-outcome.ts:61-71`) returns `stale` when `Modified_Time` is not newer than the stored time (`field-ownership.ts:158`).
     - So an `unchanged` decision always means Zoho was edited after the stored time, but no register field differs.
     - On main, `apply()` sent only `update` and `conflict` to the register, so for `unchanged` the newer `Modified_Time` was thrown away.
     - This covers edits to fields the register does not hold, picture edits, and LAX's own write-backs to Zoho.
   - The fix (`zoho-artwork-sync-service.ts:311-319`) also sends `unchanged` to `applyZohoChange`. I checked what that write does when no field changes:
     - `applied` is empty, so the version stays the same (:366).
     - No `zoho_change_applied` history event is written (:372).
     - `publishCatalogueChange` returns early when nothing changed (:1100-1101).
     - With no conflicts, no conflict rows are written.
     - The only writes are `zoho_modified_at` and `updated_at`. No DB triggers exist on the register, so nothing echoes back to Zoho.
   - A dry run stays read-only, because `apply()` runs only when `mode === "live"` (:210).

2. **Verified: the regression tests fail without the fixes.** I put the two source files back to their merge-base versions and kept the new tests:
   - Worker: "moves the record's Zoho time to Zoho's latest Modified_Time when no register field changed" **fails**.
   - Worker: "changes nothing in a dry run" still passes. That is expected, because it is a guard, not a regression test.
   - LAX Admin: both new `FromZohoRecord: Catalogue values Zoho does not hold` tests **fail**.
   - With the fixes in place, all of them pass.

3. **Verified: the "None" comes from the kit's empty cell, not from data. The fix uses the existing convention.**
   - Where the word comes from:
     - `KeyValueList` draws `EmptyValue` for a `null` value (`key-value-list.tsx:58-59`).
     - `EmptyValue` is `<span aria-hidden>—</span><span className="sr-only">None</span>` (`packages/staff-ui/src/data/cells.tsx:22-29`).
     - The data path holds no "None" string. The worker's `toYear` returns a number or `null` (`to-catalogue-product.ts:22-25`), and shop-admin's compiled CSS includes `.sr-only`.
   - What staff and screen readers got: I measured main in Chromium. The visible row shows only the dash, at #666969 on #fff (5.54:1) and #8c8f8f on #181a1a (5.36:1). But the Year `<dd>` has `textContent` `—None` and `innerText` `—\nNone`, and the ARIA snapshot reads `definition: None`.
   - Why the wording is right:
     - "Not in Zoho yet" is not invented. The kit's `SourcedField` documents it as the `emptyText` for Zoho-owned values (`sourced-field.tsx:29`), and LAX Admin's artwork editor already uses it for Year, Medium and Dimensions (`zoho-owned-details.tsx:76-84`).
     - `docs/design/zoho-catalogue-master.md:505` sets it as the convention.
     - It uses the same muted style as `SourcedField`'s empty state and as the `ZohoPriceValue` "Not set in Zoho" row next to it.
   - With the PR, measured: `textContent` and `innerText` are exactly "Not in Zoho yet", and the ARIA snapshot reads `definition: Not in Zoho yet`. Contrast is #5b5e5e on #fff = 6.55:1 in light and #a4a7a7 on #181a1a = 7.21:1 in dark. Both pass AA.

4. **Verified: kit and design rules are kept.**
   - No `@auction/ui` in the diff (0 matches). The new `zoho-catalogue-value.tsx` imports nothing, and the record still uses `@auction/staff-ui`.
   - No new visual design: one `text-staff-muted` span, the same pattern as `zoho-price-value.tsx`.
   - The kit is unchanged.

5. **Not blocking: "Zoho last edited" will now also move when LAX itself writes to Zoho.**
   - The write-back to the `Status` picklist and the `LAX Listing` field moves Zoho's `Modified_Time`. On main, the notice that follows was `unchanged`, so the time stayed. Now it moves.
   - The From Zoho lists sort by `zoho_modified_at DESC NULLS LAST` (`drizzle-artwork-register-queue.reader.ts:31`, `drizzle-register-overview.ts:136`). So a record LAX just offered or sold will now jump to the top.
   - This matches what the label says, since it is Zoho's own last-edit time. But it is a visible ordering change that the PR body does not mention. Please mention it so staff aren't surprised.
   - Related: sold-while-live `markedAt` uses `entry.zohoModifiedAt ?? now` (`drizzle-artwork-register.repository.ts:525`). When a sweep raises the flag later, after an edit that changed no field, it now records that later time. That was already true after any field update, so this only widens it slightly.

6. **Not blocking: the register behaviour the fix relies on has no integration test.**
   - The worker test mocks `applyZohoChange` (`zoho-artwork-sync-service.test.ts:59`). So "a newer `modifiedAt` with no field changes moves `zohoModifiedAt`, keeps the version and writes no event or outbox row" is proven only by reading the code.
   - Suggest one case in `artwork-register.integration.test.ts`, in the `applyZohoChange` block (:291), so a later edit to the repository can't quietly start bumping versions or publishing `catalogue_changed` for every Zoho save.

7. **Not blocking: Zoho's `-None-` picklist value is not treated as empty.**
   - `ZohoCatalogueValue` (`zoho-catalogue-value.tsx:10`) treats only `null` and blank strings as missing.
   - Elsewhere this codebase records that an unset Zoho picklist reads back as `"-None-"` (`apps/worker/src/integrations/zoho/fulfilment/plan-order.ts:201-203`), and Products `Status` is a picklist (`writeback-mapping.ts:1-2`).
   - The worker's `text()` (`to-catalogue-product.ts:3-7`) would store `-None-` as Status as it is, and the page would show a literal "-None-".
   - I found no evidence that the Products COQL read returns it, since the fixtures have none, so this is a risk and not a reproduced bug.
   - If it can happen, normalise it at the source, in `text()` for picklist fields, not in the UI.

8. **Not blocking (follow-up): the kit's `EmptyValue` still copies as "—None" everywhere else.** This PR rightly leaves the kit alone. But every other empty `KeyValueList` row and `DataTable` cell in both admins still pastes as `—None`, and the `innerText` line break shows up in copied text. That is a kit-level choice, for example `aria-label` on the wrapper rather than an sr-only text node. It deserves its own ticket.

9. **Nit: test cast.** `heldCopy()` in `zoho-artwork-sync-service.test.ts` (the new describe block at :290-302) uses `as unknown as ArtworkRegisterEntry`. The neighbouring tests do the same, so this is fine for consistency. Building the entry from `assessProduct(product(1)).newEntry` is a good way to guarantee the decision is `unchanged`.

10. **Verified: gates I ran on `7ca85b12` (4 shared CPUs, low parallelism).**

    | Gate | Result |
    |---|---|
    | `pnpm install --frozen-lockfile`, then a turbo build of the dependency packages | pass |
    | `apps/shop-admin` `vitest run --maxWorkers=2` | 182 files, 1987 tests, all pass |
    | `apps/worker` `vitest run src/integrations/zoho --maxWorkers=2` | 66 files passed and 4 skipped, with 621 tests passed and 19 skipped |
    | `apps/worker` `zoho-artwork-sync-service.test.ts` | 20/20 |
    | `tsc --noEmit` for shop-admin and worker | pass |
    | Worker build: `tsc -p tsconfig.build.json --noEmit` | pass |
    | `next build` for `apps/shop-admin` | pass. The only warning is the existing `@prisma/instrumentation` "Critical dependency". `/from-zoho/[registerId]` is 10.1 kB, with 529 kB first load. |
    | `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, `lint:test-mocks` | all exit 0 |
    | `biome check` on the 5 changed files | clean |
    | Revert check (finding 2) | the new tests fail without the fixes |

    - Not run: the full worker suite, and the shop-api tests. shop-api is untouched, and its CI shards are green. The persistence integration tests need a database.
    - CI on `7ca85b12`: all 38 check runs are complete. `ci-result`, `browser-gates`, `static-checks`, `build`, `test`, every vitest shard and `ui-chromium` succeeded, and the rest were skipped by path filters. The legacy commit status shows "pending" with 0 statuses, which is normal here. No reviews yet.

11. **Verified: screenshots, all states in light and dark at 1280 and 375px.**
    - How I took them:
      - I bundled the **real** `FromZohoRecord` with esbuild, twice: the PR's version and main's version (copied from the merge base).
      - Server actions and `next/navigation` were stubbed. The fixture is the test file's `detail()`.
      - The page was styled with LAX Admin's compiled CSS from this branch's `next build` (`.next/static/css/*.css`).
      - Dark mode is the `.dark` class on `<html>`.
      - I drove it with Playwright Chromium.
    - States:
      - before / no year
      - before / all four empty
      - after / no year
      - after / all four empty (Year, Medium, Size "" and Status in Zoho)
      - after / every value held
    - That is 20 renders, each saved as a full-page shot and a Catalogue-card shot, 40 PNGs in all. They are in the scratchpad (`pr1617-shots/`), with `measurements.json`, and are not committed.
    - Results:
      - No horizontal scroll at 375px (`scrollWidth - innerWidth = 0` in all 20).
      - No console or page errors.
      - Before: the dash only, no visible "None".
      - After: "Not in Zoho yet" lines up with "Not set in Zoho" on the price row, in the same muted colour, in both the side-by-side (1280) and stacked (375) layouts.
      - A held Year still reads "2024" at full contrast: 17.48:1 in light, 14.91:1 in dark.
