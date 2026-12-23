# Evidence: catalogue dialogs, prices and release alerts

## How these shots were made

The seeded stack (Postgres, Redis, the APIs and a staff sign-in) was not used, and
`scripts/real-page-shots.mjs` has no LAX Admin routes. So these are **component-level** shots: a
throwaway page (not committed) rendered the two real dialog components with `next dev` from
`apps/shop-admin`, and Playwright filled and submitted them. `before/` is the two dialog files as
on `origin/main`; `after/` is this branch. Same page, same script, 1440x900 and 375x812, light and
dark. The round "N" badge in the corner is the Next.js dev indicator, present in both.

| Shot | State |
|---|---|
| `artist-create-errors-*` | New artist, submitted with the name and web address empty |
| `proof-listing-errors-*` | Create proof listing, Hors commerce chosen, count 5 (only 1 kept), approval not ticked, submitted |

All 16 files were opened and compared pair by pair; none is byte-identical to its pair.

## What differs

Only the error summary: after a failed submit a "There is a problem" box sits at the top of each
dialog, with one link per problem, and takes focus. The inline messages under each field stay,
word for word. At 375 the proof dialog's approval message, which was below the fold before, is now
listed at the top.

## What has no shots, and why

- **Price labels and counts** (edition framing card placeholder, delivery regions and quotes,
  framing and merchandise limits, offer at auction, Zoho price, release alert counts) are the same
  text as before by design. A before/after pair would be byte-identical, which proves nothing, so
  none is shown. `apps/shop-admin/src/lib/catalogue-price-strings.test.ts` and the release alert
  tests pin the exact strings instead.
- **Accept artist application** has one text field and one tick box, so it stays inline-only and is
  unchanged.
