# LA2 loading routes: loading state next to the loaded page

Each `*-compare.png` has the loading state on the left and the loaded page on the right, so the
shape can be judged. The single-state files (`*-loading.png`, `*-loaded.png`) are the same shots
on their own. Names read `<page>-<width>-<scheme>-<state>`: widths 1440 and 375, light and dark.

| Page | Loading route |
|---|---|
| `featured` (Featured on home) | `SectionsPageSkeleton` with plain cards: Cover image (`picker` body, status chip), then Featured prints, artists and categories (`orderedList` body with footer controls) |
| `delivery-regions` | `SectionsPageSkeleton`: Regions (`table` body, 5 rows, stacked below 768px, footnote), Not delivered to (action placeholder) |
| `framing` | `ListPageSkeleton toolbar={false} density="comfortable"` with the page's description, real column headers and widths, the primary action placeholder and the footnote |

## Measured heights

Height of the page content (title down to the last element) in px, loading vs loaded, the same
in light and dark.

| Page | 1440 loading | 1440 loaded | 375 loading | 375 loaded |
|---|---|---|---|---|
| featured | 1626 | 1662 | 2088 | 2168 |
| delivery-regions | 631 | 619 | 1012 | 979 |
| framing | 554 | 422 | 619 | 840 |

Before this change, Featured on home was about 1124 vs 1642 at 1440 and 1218 vs 2108 at 375.

## How they were taken

LAX Admin was run in dev (`next dev`) with a temporary route, not committed, that renders the
route's `loading.tsx` and the real page components (`HomeFeaturesEditor`, `DeliveryRegionsEditor`,
`FramingCatalogue`) with fixture data, in the same wrapper. No backing stack or sign-in was
involved, so the staff shell (sidebar, top bar) is not in the shots. Animations were disabled.
Fixtures: the cover not set (the picker state), three rows in each featured list, the four
delivery regions plus "Everywhere else" and two restricted countries, five framing options with
no placeholder-price notice.

## Where the shapes still differ

- Featured on home: the loaded page has a breadcrumb row (36px) that the loading route does not
  draw, and at 375 the real Featured categories footer wraps its button under the add control
  (44px), which the loading footer does not. Card heights otherwise match to the pixel.
  The drop zone is 140px tall as drawn by the page (not 120px).
- Delivery regions: the loading table header is a placeholder bar; the real header has column
  names. "Not delivered to" draws one facts row (64px), the real body is a sentence (52px, more
  lines when many countries are listed). The stacked rows at 375 are close to, not exactly, the
  real rows.
- Framing: the table skeleton is `DataTable`'s own and draws 8 rows regardless of how many
  options exist, and the real page may show a placeholder-prices notice above the table.
  At 375 `DataTable`'s skeleton rows (59px, two bars) are shorter than the real stacked rows
  (115px), so the loading state is shorter than the loaded page. Making `DataTable`'s own narrow
  skeleton rows match is a follow-up: it is shared by every list page, so it needs its own change.
