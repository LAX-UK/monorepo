# lax shop: artwork viewer and filters on the kit

File names: `shop__<state>__<width>__<light|dark>__<before|after>.png`, at 1440 and 375 px.
Before is `main`, after is this branch.

## How these were captured

The shop's real routes need the API and database, which this run does not have. Each state is the
real component, with the real shop layout, header, footer and production CSS, mounted on a
throw-away page in a local `next dev` of the shop and filled with made-up fixture data (an
invented edition "Vessel Study", invented facets, three pictures from the shop's own public
folder). No real people or data. The throw-away page is not in the PR. The round "N" badge in the
corner is the Next.js dev indicator. Before is `main`'s viewer, filter and CSS files on the same
page; after is this branch.

## States captured

| State | File prefix |
|---|---|
| Artwork viewer, fitted, three images | `viewer` |
| Artwork viewer, zoomed in | `viewer-zoomed` |
| Artwork viewer, a single image (no count, no previous/next) | `viewer-single` |
| Catalogue filters (sort and three facets, one option checked), all sections open | `filters` |
| Catalogue filters with the Artist section closed | `filters-collapsed` |
| Catalogue filters with keyboard focus on the Price title | `filters-focus` |
| Order problem form, untouched | `order-problem` |
| Order problem form after an empty submit | `order-problem-errors` |
| Order problem form with 2,001 characters (the "2,000 characters" message) | `order-problem-too-long` |

The order problem shots are unchanged from the earlier capture: the text is identical before and
after.

## Not captured, and why

- **Basket panel:** not changed by this PR, so it has no before and after. It stays as on `main` because the kit has no non-modal anchored panel.
- **Structured data:** has no screen. It is pinned by `artwork-structured-data.test.ts`, written
  and passing on `main` before the formatter was swapped, and still passing after.

## What differs between before and after

- **Viewer:** the shell is the kit's full-screen dialog. The top bar and the bottom navigation bar
  change colour in light mode, from white to the kit canvas, a slightly warmer off-white
  (`#ffffff` to `#f7f7f6`, measured from the 1440 shots). The image area, the controls and the
  title are otherwise unchanged; in dark mode the difference is one step of one channel. The close
  button is now the kit button in the bar's flex row, same size, and the gap from Zoom to Close is
  16px as on `main`. Left and right arrows change
  image wherever focus is inside the dialog, and the dialog is named once (no separate
  description).
- **Filters:** native disclosures replace the accordion. Each facet title is still a heading (an
  `h3`), there is no hairline under the last facet, and spacing and chevron match within a pixel.
  Closed sections stay closed while the shopper uses the filters. Facet titles stay semibold
  (`font-weight: 600`, as on `main`): a shop rule on the filter rail overrides the kit's medium
  default, and the computed weight of Sort, Artist, Price and Size reads 600 in the 1440 and 375,
  light and dark, captures (also pinned by a test). **Keyboard focus ring:** the title's ring changes
  from the shop's grey ring to the kit's 2px focus ring (`filters-focus` shots).
- **Order problem and structured data:** no visible change; the text and the JSON are identical.

## Tests

Component tests cover the filter sections closing and reopening (the `open` attribute, an `h3`
per title), a closed section staying closed when the rail or pending state changes, the 600 facet
title weight, the viewer's arrow keys with focus on a button, the viewer's name, and the kit dialog's
`description={null}` and `onKeyDown` options. The structured data test pins the JSON.
