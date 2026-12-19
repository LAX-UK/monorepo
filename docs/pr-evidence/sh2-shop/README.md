# SH2: lax shop artwork viewer, basket panel, order problem, structured data, filters

File names: `shop__<state>__<width>__<light|dark>__<before|after>.png`, at 1440 and 375 px.
Before is `main`, after is this branch.

## How these were captured

The shop's real routes need the API and database, which this run does not have. Each state is the
real component, with the real shop layout, header, footer and production CSS, mounted on a
throw-away page in a local `next dev` of the shop and filled with made-up fixture data (an
invented edition "Vessel Study" by "Flora Powers", an invented order "LAX-1042", a generated
picture). No real people or data. The throw-away page is not in the PR. The round "N" badge in the
corner is the Next.js dev indicator.

## States captured

| State | File prefix |
|---|---|
| Artwork viewer, fitted, three images | `viewer` |
| Artwork viewer, zoomed in | `viewer-zoomed` |
| Basket panel with an item, a framing and a picture | `basket-added` |
| Basket panel with an item, no picture, no edition line or framing | `basket-added-no-picture` |
| Order problem form, untouched | `order-problem` |
| Order problem form after an empty submit (error summary and field errors) | `order-problem-errors` |
| Order problem form with 2,001 characters (the "2,000 characters" message, the formatter change) | `order-problem-too-long` |
| Catalogue filters (sort and three facets, one checked) | `filters` |

## Not captured, and why

- **Basket panel, empty:** the panel only opens after something is added, so it has no empty state.
  The empty basket page itself is not part of SH2.
- **Structured data:** has no screen. It is pinned by `artwork-structured-data.test.ts`, written and
  passing on `main` before the formatter was swapped, and still passing after.
- **Filters collapsed:** each section opens and closes (native `details`); the captured state is the
  default open set. The collapsed state is covered by the component tests.

## What differs between before and after

- **Viewer:** the shell is the kit's full-screen dialog, so the background moves from the shop page
  colour to the kit canvas (a slightly warmer off-white in light mode); bar, controls, image and
  navigation are otherwise unchanged. The close button is now the kit button, same size and place.
- **Basket panel:** this is the one visible change. The small card under the header becomes the
  kit's right-hand side panel: full height, title bar with Close, the item, and the two buttons
  pinned at the bottom. It is still non-modal (the page behind stays usable), still names the item
  for screen readers, and focus still goes back to where it was. Needs design sign-off.
- **Order problem and structured data:** no visible change; the text and the JSON are identical.
- **Filters:** native disclosures replace the accordion; spacing and chevron match within a pixel.
