# Bid home: Notable results, Departments in upcoming, artists work-first

Spec `docs/design/bid-home-ux.md` section 8, PR 5 (H7-H10, section 6 order).

## How these were made

`harness/run.mjs` draws the home page for each scenario, at 1440, 768, 375 and 320px, in light and
dark, and writes `{scenario}-{width}-{theme}.png` here. It runs the real `getHomeData` (state,
lot pool, section builders), the real cover, hang and `HomeSectionsView`, over made-up fixtures
(`harness/scenarios.ts`: invented titles and artists, generated SVG pictures). Only the network
(`harness/stubs/server-boundaries.ts`, which answers `/lots` and `/sales` the way the API does,
including the `hammerDesc` sort and the page limit), the router and `next/image` are stubbed. CSS is
`apps/web/src/app/globals.css` compiled with Tailwind 4; Chromium via Playwright at
deviceScaleFactor 1, full page. The header, footer and fonts (Montserrat and Outfit load through
`next/font` in the layout) are not drawn, so text is in the fallback face.

```
pnpm install --frozen-lockfile
pnpm turbo run build --filter='@auction/web^...'
CHROMIUM_PATH=<chromium binary, if Playwright's own is not installed> \
  node docs/design/screenshots/bid-home-notable-results/harness/run.mjs [scenario ...]
WALK=1 node .../harness/run.mjs between-none     # also rewrites walk.txt
```

No page scrolls sideways at any width (the script warns if one does).

## Scenarios

- `between`: between seasons with four ended sales in the year (one of 180 lots, whose top prices
  were catalogued first). Cover, "Recently sold" hang, **Notable results** (two rows of four, at
  most two per department), Recent results with its four lot cards, Selling, Departments, Artists
  (three show a work, the fourth falls back to the portrait), Press.
- `between-few`: one sale with 22 sold lots. The hang takes 12 and Recent results 4, leaving six, so
  Notable results shows **one row of four**.
- `between-none`: the only ended sale is over a year old. **No Notable results**, no Recent results;
  the order is cover, Selling, Departments, Artists, Press.
- `upcoming`: three upcoming sales. Order: cover, In this sale, Highlights, Coming up, **Departments**,
  Recent results (with its four lots), Selling, Alerts.

Not drawn: the live and just-ended states (this PR does not touch them; their order is unchanged
and covered by `home-state.test.ts`), and a signed-in buyer.

## Keyboard and screen reader walk

`walk.txt` (between seasons, 1440px). Tab goes cover, hang, then the Notable results "All results"
link and **one stop per lot card** (the title link), then Recent results. Every stop shows a focus
style. The section is a landmark named "Notable results"; each card is an `article` with a level-3
heading holding the one link; pictures have `alt=""` inside the link; the price reads as "Sold for
£N". The heading order is h2 section, h3 lots.

## Seen while checking, outside this PR

- At 320 and 375px the Recent results figures strip runs "£1,143,188" into "£75,000"
  (`between-320-*`, `upcoming-320-*`).
- At 768px the "Hear about new sales first" alerts band squeezes its text into one word per line
  (`upcoming-768-*`), and the cover's "Sell with LAX" link wraps (`between-768-*`).
