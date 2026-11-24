Verdict: SHIP

# Review of PR #1684: Shop times name their zone, and lax.art and Shop dates read London (CSW-96, CSW-100)

Head reviewed: `92a6a58af` (`fix/shop-art-zoned-dates`). It is 4 commits behind `origin/main` and merges into it cleanly (`git merge-tree`).

## Plan and audit match

- Plan: phase 4, group 5.2, PR 4 ("shop-portal and Shop: zoned `formatShopDateTime` (CSW-96). lax.art and Shop: ranges and London time (CSW-100)"). Wave 4. It matches.
- CSW-96: `formatShopDateTime` now reads "12 Nov 2026, 14:05 GMT" / "BST". The same-day reserve line reads "reserved until 10:30 BST.". Both go through `@auction/datetime` (`formatDate` and `formatTimeWithZone` with `LONDON_TIME_ZONE`). This follows the zone-label rule: a time someone acts on names its zone.
- CSW-100: the hand-built exhibition range is replaced by the shared `formatDateRange` in London ("16–20 Apr 2026"). Exhibition press dates and Shop's "Asked on" date now read London rather than UTC or the browser's zone. Every place the row cites is fixed.

## Owner rules

- Dates go through `@auction/datetime` only. No new formatter is added, and `formatShopDateTime(iso)` keeps its signature. `lint:datetime` passes.
- The changes are text only: no layout, colour, font, accent or logo change, and money isn't touched.
- Intended visible changes: Shop account times gain "GMT"/"BST". A one-month lax.art exhibition reads "16–20 Apr" rather than "16 Apr – 20 Apr", and exhibition ranges read "Sep" rather than "Sept". Dates near midnight no longer shift by a day.

## Code (SOLID / clean)

- The code is small and focused. A local `SHOP_TIME_ZONE` constant is replaced by the shared `LONDON_TIME_ZONE`, and the hand-built range (about 10 lines) is deleted in favour of the kit function.
- `parseIsoDate` builds UTC midnight, and London is never behind UTC, so a `YYYY-MM-DD` exhibition date can't slip to the day before.

## Follow-ups (not blocking; they belong to 5.2 PR 5 / CSW-98)

1. **lax.art story dates are still UTC with "Sept".** `apps/art/src/lib/editorial/editorial-story.vm.ts:26` (`formatStoryDate`, used on the story byline and the hub) still calls `formatDate(date, "UTC", { engineSept: true })`. The new comment in `editorial-card.vm.ts` says exhibition dates are "read in London like every lax.art date", which isn't true yet. The PR also briefly splits lax.art between "Sep" (exhibitions) and "Sept" (stories), on different pages. Move `formatStoryDate` to `LONDON_TIME_ZONE` and drop `engineSept` in 5.2 PR 5. You could also do the London part here, since it's one line.
2. **The Shop order page still has two zoned forms.** The timeline reads "12 Nov 2026, 14:05 GMT" and the invoice card reads "Thu 12 Nov, 14:05 GMT" (`formatWhen`). Both now name the zone, which was the row's complaint. The audit's suggested `formatWhen` alignment can follow if the owner wants one form.
3. Nit: at 375px the far-dated reserve line wraps as "…14:05 / GMT.", so the zone sits alone on the next line. `formatTimeWithZone` joins the two with a normal space. A no-break space in the shared helper, a separate kit change, would keep "14:05 GMT" together everywhere.

## Accessibility

- The `<time dateTime>` attributes are unchanged on the timeline. The zone is plain text, so screen readers read "GMT"/"BST". Nothing else changes.

## Screenshots (my own render)

I rendered the real `ShopOrderTimeline`, the reserve lines and the shared range from the PR head, with LAX Shop's built CSS and fonts, at 375px and 1280px, light and dark. I didn't commit them.
- The timeline shows "14 Oct 2026, 22:31 BST", "15 Oct 2026, 09:02 BST" and "26 Oct 2026, 09:00 GMT", which is correct across the clock change. The reserve line shows "10:30 BST.", and the range shows "16–20 Apr 2026".
- The text and markers read correctly in both themes. There's no horizontal scroll (`scrollWidth` 375 / 1280).

## Gates I ran on the PR head

- `vitest run --maxWorkers=2`:
  - `packages/shop-portal`: 22/22
  - `apps/shop`: 812/812 (131 files)
  - `apps/art`: 873/873 (114 files)
- Zone independence: the Shop alert and orders tests pass under `TZ=Pacific/Kiritimati` (35/35), and lax.art's editorial tests pass under `TZ=America/Los_Angeles` (133/133).
- `tsc --noEmit` in `packages/shop-portal`, `apps/shop` and `apps/art`: pass.
- `turbo run build` for `@auction/shop-portal`, `@auction/shop` and `@auction/art`, including both `next build`s: 19/19 pass.
- `biome check` on the touched paths: clean.
- `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:deps`, `lint:client-boundary`, `lint:test-mocks`, `lint:datetime`, `lint:web-guardrails`, `lint:layers`, `lint:compositor` and `lint:legal-names`: all pass.
- No e2e spec asserts the changed strings (I grepped for "reserved until", "Asked on" and the range forms).

## Conflicts with other open PRs

- No other open PR touches these 10 files.
- #1660 (`formatRelative`, CSW-101 kit) changes `@auction/datetime` but not the functions used here.
