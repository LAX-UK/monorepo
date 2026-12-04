# Sales list and ATG state: mockups

Static, illustrative mockups for `docs/design/staff-sales-atg-state.md`. The staff-ui kit components are the source of
truth; the colours, radii and sizes are the kit's tokens (`packages/branding/public/lax-system.css`) and the icons are
the kit's lucide icons. All sale names are made up, and the page is drawn as if it were Sat 12 Dec 2026, 10:00 GMT.

- `index.html` contains:
  - the proposed Bid admin Sales list: attention strip, cards, tabs with counts, toolbar, and one badge per row with
    the department and platform on the line under the title, across art, watches, jewellery and cars;
  - today's row for comparison;
  - the ATG card on the sale page (closing, changed on ATG, and the read-only view);
  - the row menu for an ATG sale, with one note for the disabled lifecycle actions;
  - every state, with the bucket it is counted in.
- `sales-{width}-{theme}.png` are full-page captures of `index.html` at 1440 and 375 px wide, light and dark, taken in
  Playwright Chromium. At 375 px the tabs give way into "More", search and buttons take the full width, every state
  has a stacked row with its `…` menu, and there is no horizontal scroll.
