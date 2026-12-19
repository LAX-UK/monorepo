# LA2 loading routes: loading state next to the loaded page

Each `*-compare.png` has the loading state on the left and the loaded page on the right, so the
shape can be judged. The single-state files (`*-loading.png`, `*-loaded.png`) are the same shots
on their own. Names read `<page>-<width>-<scheme>-<state>`: widths 1440 and 375, light and dark.

| Page | Loading route |
|---|---|
| `featured` (Featured on home) | `SectionsPageSkeleton`: Cover image (3 rows), Featured prints, artists, categories (3 list rows each) |
| `delivery-regions` | `SectionsPageSkeleton`: Regions (5 table rows), Not delivered to (1 row) |
| `framing` | `ListPageSkeleton toolbar={false} density="comfortable"` with the page's description and real column headers |

## How they were taken

LAX Admin was run in dev (`next dev`) with a temporary route, not committed, that renders the
route's `loading.tsx` and the real page components (`HomeFeaturesEditor`, `DeliveryRegionsEditor`,
`FramingCatalogue`) with fixture data, in the same wrapper. No backing stack or sign-in was
involved, so the staff shell (sidebar, top bar) is not in the shots. Animations were disabled.

## Where the shapes differ

- Featured on home: the real cards are plain bordered cards with 24px padding and no header
  divider, not `Section` cards, so the loading cards are close but not identical in padding and
  total height.
- Delivery regions: the loading table header is a placeholder bar; the real header has column
  names. The "Not delivered to" body is one row, the real one is a sentence.
- Framing: the table loading state draws 8 rows; the page shows however many options exist.
  The real page also has a primary action and, sometimes, a placeholder-prices notice, which the
  loading state does not draw.
- The loaded pages have breadcrumbs (featured, delivery regions); the loading routes do not.
