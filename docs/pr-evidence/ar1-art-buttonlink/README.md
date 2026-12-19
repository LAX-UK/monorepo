# AR1: lax art buttons and links on the kit, screenshots

Real lax art routes, before (`origin/main`) and after (this branch), at 1440 and 375, light and dark.
Files are named `<before|after>-<page>-<width>-<theme>.png`. Fixture data only: the local seed
(`db:seed:local`, `seed:catalogue`, `seed:editorial-showcase`) behind shop-api, art in `next dev`.
The Next dev-tools indicator is hidden, transitions are off, and pages are full-page captures unless
noted.

## Captured

| Page | Route | Converted links it shows |
| --- | --- | --- |
| `home` | `/` | featured artist "works" link, guide promo link |
| `art-hub` | `/art-hub` | podcast and collecting links |
| `catalogue` | `/artworks` | (no "Next page" link on the seeded data; see below) |
| `stories` | `/stories` | podcast episode link, story card actions |
| `story-cta` | `/stories/showcase-welcome` | story call-to-action button |
| `help-index` | `/help` | category pills |
| `help-category` | `/help?category=returns` | selected category pill (`aria-current`) |
| `help-search` | `/help?q=return` | "clear search" icon link |
| `help-article` | `/help/can-i-return-an-artwork` | "Contact us" |
| `for-artists` | `/for-artists` | "Apply" |
| `search-browse` | `/search` | "Browse all" on the browse card |
| `search-results` | `/search?q=light` | results page |
| `phone-menu` (375 only) | `/`, menu open | "Create account" (mobile auth section) |
| `artwork-more-options-sheet` (375 only) | `/artworks/harbour-light`, "More options" open | "More from this category" |
| `focus-help-article-contact`, `focus-for-artists-apply` (1440) | keyboard Tab then focus | focus ring on a converted link |

## Result

Every before/after pair was compared pixel by pixel. 55 of the 56 pairs are identical. The one
difference, `catalogue` at 375 dark (7.4% of pixels, inside the category carousel and first card
images), is image decoding and carousel position between two page loads: the two shots look the same
side by side, and the same page at 1440 and in light is identical. `ButtonLink` renders the same
classes as `buttonVariants()` plus the same `Button` base, so no value needed snapping to a token and
there is nothing to compare by eye.

The committed PNGs are reduced to a 128-colour palette to keep the folder small (the full-colour
files were 56 MB); the pixel comparison above was run on the full-colour captures.

## Not captured, and why

- **Enquiry confirmation** (`art-enquiry-confirmation.tsx`): reaching it means sending an enquiry from
  an artwork page, which needs the sign-in status service (the shop identity app). It was not running
  in this environment, so the artwork page shows "We could not verify your sign-in status" and has no
  enquire button. Covered by the component's unit tests and the type check instead.
- **"Next page" links** (catalogue and search results): the seeded catalogue has four works, so no
  second page exists. The link is the same swap as the others.
- **Editorial card actions with a mailto or external address**: no seeded story uses one; the three
  cases (site path, external, mailto) and the unsafe-link fallback are covered by
  `art-editorial-link.test.ts`.
- **Signed-in states**: not needed, none of these links changes when signed in.
