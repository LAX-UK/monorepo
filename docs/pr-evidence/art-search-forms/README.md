# lax art: search, filters and enquiry forms on the kit: screenshots

Real lax art routes, before (`origin/main`) and after (this branch), at 1440 and 375, light and dark.
Files are named `<before|after>-<state>-<width>-<theme>.png`. Fixture data only (the local seed and
`seed:catalogue`, shop-api with editorial on, the art identity service, art in `next dev`). Motion is
off and the Next dev indicator hidden. The committed PNGs are reduced to a 128-colour palette; the
pixel comparison was run on the full-colour captures.

## Captured

| State | Route and action | Result |
| --- | --- | --- |
| `search-results` | `/search?q=light&tab=available` (full page; shows the search field and its Clear link) | identical |
| `search-sort-open` | same, sort menu open | identical |
| `search-filters-open` | same, Filters sheet open | identical |
| `focus-search-price-field` | Filters sheet, keyboard focus on "Min (£)" | differs, see below |
| `catalogue-filters-open` | `/artworks`, Filters drawer open | identical |
| `enquiry-empty` | home, "Begin a private enquiry" sheet | identical |
| `focus-enquiry-field` | keyboard focus on Name | identical |
| `enquiry-errors` | empty form submitted (summary and inline errors) | identical |
| `enquiry-sent` | form filled and sent (confirmation) | identical (0.01–0.05% of pixels, text anti-aliasing) |

## What changed on screen

Only the two price fields ("Min (£)" and "Max (£)") in the search Filters sheet. They moved from the
older `Input` and `Label` to the kit `Field` and `TextInput` (44px, same digits-only behaviour).
Differences, all within a token snap:

- the box edge and corner radius take the kit control tokens (6px radius, control edge colour);
- the label to box gap is about 2px wider (the kit's 6px gap plus a 20px label line, against the old
  4px gap with a tight line height);
- in dark mode the box has the kit surface fill instead of being transparent.

The 44px height and the focus ring are the same. The pairs differ in 1–7% of pixels at 1440 and 375
(up to 13% of the narrow sheet in dark).

## Left out, and why

- **Catalogue Filters drawer price fields** (`PriceInput` in `artwork-catalogue-filter-body.tsx`):
  the kit `Field` label is fixed at medium weight, while this drawer uses regular-weight labels, so
  swapping would change how the drawer looks. It stays on the older `Input` and `Label` and keeps its
  entry in the kit adoption baseline. The drawer is unchanged, which the `catalogue-filters-open`
  pairs show.

## Not captured, and why

- **Follow artist error** (`art-artist-follow-control.client.tsx`): the error line only shows after
  signing in, following an artist and a failed "Turn on" request. It is not swapped (see below).
- **Enquiry from an artwork page**: not captured; it renders the same `ArtEnquiryForm`, which is
  unchanged and shown through the general enquiry sheet.
- **Enquiry send-failure notice**: reached only when shop-api rejects the send; covered by tests.
- The first enquiry sent from a fresh browser closes the sheet (the visitor session is created and
  the page re-renders), on `main` as well. The `enquiry-sent` shot is the second send in that browser.
