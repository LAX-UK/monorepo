# Pictures, pagination and sell sections on the kit: screenshots

Real pages, before and after, captured with `node scripts/real-page-shots.mjs --compare <ref> --stub-images`
(see `docs/design/real-page-shots.md`). Files are `<before|after>-<route>-<width>-<theme>.png`, at 1440
and 375, light and dark. "Before" is the branch's fork point on `main` (`2dc4fb8d`); "after" is this branch.

**Fixture data.** A local stack seeded with `db:seed:local` and `db:seed:demo-full` (fictional people
and works only). Extra fixture rows, added by SQL for the shots only: the demo sales were copied so
Upcoming has 60 sales (three pages of 24), and one demo sale and one demo lot were given picture
lists. **Pictures are generated placeholders**, not photographs: the seeded picture hosts cannot be
reached from the capture machine, so `--stub-images` (new, in `scripts/real-page-shots.mjs`) answers
every picture request with a plain gradient. The set has a near-black and a near-white picture and
mid-tones, and the same URL gets the same one before and after, so a caption can be judged on the
darkest and the lightest picture (the near-black lots in `sale-pictures` and `lot-gallery`, the
near-white sale cards in `sales-list`).

| Screen | Route | What it shows |
| --- | --- | --- |
| `sale-pictures` | `/sales/sale/<sale>` | Sale page: cover, highlights, lot cards, sale terms (now a kit disclosure). |
| `lot-gallery` | `/lot/lot/<lot>` | Lot page with nine pictures: hero, strip, "More from" rail. |
| `sales-list` | `/sales` | Sales list, rows with covers; the filter rail open at 1440. |
| `sales-pagination` | `/sales?tab=upcoming&page=2` | Page 2 of 3, scrolled to the pagination. |
| `sales-focus-filter` | `/sales` | Keyboard focus on the "Department" filter group. |
| `sales-focus-pagination` | `/sales?tab=upcoming&page=2` | Keyboard focus (`:focus-visible`) on "Next". |
| `how-to-sell` | `/sell/how-to-sell` | Prepare and photo sections, panels closed. |
| `sell-sections` | `/sell/how-to-sell` | Same page with "Watches & clocks" and "Step 1" opened. |

## What changed on screen

- **Pagination:** the kit row: "Previous / 01 02 03 / Next", the current page a dark filled cell, 44px
  targets, a ring on keyboard focus. Before it was bare "01 02 03" text with the current page in bold.
  It now also links page 1 when the window has moved past it.
- **Sell sections and sale terms:** the kit disclosure (14px title, chevron, hairlines between panels);
  the terms sit in the kit's card frame.
- **Pictures:** captions and counts over pictures use the on-media tokens. Visible changes: the
  "+N" count on the thumb pile is a dark chip with light text (it was a white 50% pill); the picture
  counter on the phone swipe view and the video play disc use the chip colour; the day-gallery
  "more" tile's veil is the scrim colour; card washes on sale pictures are the scrim at 15% and 30%
  (were black at 10% and 20%); the "More from" card backdrop is the sunken surface (was the brand
  obsidian; seen only while the picture loads). The filmstrip's top border is the subtle line token.

## Not captured, and why

- **Lot gallery "View all" sheet, thumb pile, filmstrip, hero hover wash; phone swipe counter:**
  the lot page in this build renders its own media viewer (`lot-media`), not `components/gallery`, so the
  hero cluster, "+N" pile and the "View all" sheet are not reachable on any seeded route. The swipe
  counter only shows over a phone swipe. Covered by unit tests (`view-all-sheet.test.tsx`).
- **Auction-day gallery, its overflow tile, play disc and "View all" sheet:** the seeded sale with
  day pictures did not render the gallery section on the capture machine (`bid-sale-day-sheet` timed out
  on "View all"). Covered by `saleroom-day-gallery.test.tsx`.
- **Sale cards in the editorial variant:** no route in the seeded set renders it.
- **Sales filters, kit disclosure:** left out of this PR (see the PR body), so the rail is unchanged.
- **Filter focus at 375:** the rail sits in a sheet at that width and the capture could not reach the
  group inside it; 1440 only.
- **Hover states:** not captured.
- **Focus rings:** only `after-bid-sales-focus-pagination-1440-light.png` was checked to show the ring
  on "Next" (it was retaken after the first set showed none, a timing fault in the capture, not in the
  page: `:focus-visible` matched in a separate check). The other `*-focus-*` files were not retaken
  (the capture stack was shut down before they could be), so they may show no ring. The "before" focus
  shots are the older row's own links and were not checked either.
