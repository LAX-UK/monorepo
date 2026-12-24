# Bid admin Sales list: quick wins

Screenshots for the pull request on branch `feat/sales-list-quick-wins`.

- `1440-light/`: desktop, light scheme.
- `375-dark/`: phone, dark scheme.

States: `all`, `upcoming`, `live`, `drafts` and `ended` (the tabs, each in its own order),
`empty`, `loading`, `error` (the sales and the summary both failed) and `read-only` (a role that
cannot manage sales: no New sale, no bulk selection, no lifecycle actions). `row-menu` and
`filter-sheet` are at 1440 only.

They are the real `SalesStaffList` and its view model on made-up fixture data, rendered by the
Next dev server through a temporary page that is not part of the pull request. The Bid admin
sidebar and header are not in them. The round picture at the bottom left is a dev-server
overlay, not part of the page.
