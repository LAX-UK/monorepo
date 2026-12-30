# lax bid polish pack: chip rows, search sale line, sales list, sale hero gap, Sell wording

## How these were made

`harness/run.mjs` draws each screen from the real components (hydrated in Chromium, so the scroll
rows measure and show their fades and arrows) over made-up data: invented titles, generated
pictures, sample sales. Only `next/link`, `next/image` and `next/navigation` are stubbed, and the
per-lot bidder state (a network read, nothing to show signed out). CSS is
`apps/web/src/app/globals.css` compiled with Tailwind 4. 1440 is a laptop (mouse); 375 is a touch
phone. Header, footer and fonts are not drawn.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/polish-pack-bid-public/harness/run.mjs [scenario ...]
```

Files are `{scenario}-{1440|375}-{light|dark}.png`.

## Screens

- `search-chips`: the search page's department chips (15 departments) and status chips. At 1440 the
  department row overflows: edge fade and a next arrow on the hidden side; the status row fits and
  has neither. At 375 (touch) the rows fade and scroll by hand; no arrows.
- `search-chips-scrolled`: the same row scrolled to the middle: arrows on both sides at 1440.
- `search-results`: lot cards from three sales, each with the sale's title and dates under the lot
  title. `search-results-no-sale-known`: the state when a sale could not be read: cards as before.
- `sales-list`: /sales Live now with a live row and one pinned upcoming sale: each sale appears once.
  `sales-empty`: nothing on the calendar. `sales-error`: the list could not be loaded.
- `sale-hero`: the sale page hero, anchor tabs and first section. Hero content to first section:
  145px (1440) and 129px (375) before, 113px at both after.
- `sell-hero`, `sell-closing`: the /sell main action reads "Start a submission", as the header's
  Sell menu does, in the hero and the closing call to action.

The /sell, /sales and sale-page screens have no loading screen changed by this pack.
