# lax art on the kit (buttons, links, help search, editorial accordion): screenshots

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
| `guest-drawer` (820 only) | `/`, header "Account menu" button | "Create account" and "Sign in" in the guest auth section (see below) |
| `artwork-more-options-sheet` (375 only) | `/artworks/harbour-light`, "More options" open | "More from this category" |
| `focus-help-article-contact`, `focus-for-artists-apply` (1440) | keyboard Tab then focus | focus ring on a converted link |

## Help search band and editorial accordion

These two change how the page looks, so before and after differ on purpose. Same capture setup;
`before` is the parent commit of the change, `after` is this branch. Files:
`<before|after>-<name>-<width>-<theme>.png` at 1440 and 375, light and dark.

| Name | Route | Shows |
| --- | --- | --- |
| `help-search-band-empty` | `/help` | the search band, no term |
| `help-search-band` | `/help?q=return` | the band with a term, the clear button and the results |
| `story-accordion-closed` | `/stories/showcase-welcome`, accordion scrolled into view | both questions closed |
| `story-accordion-open` | same, after clicking the first question | first question open |

What changed visually (the kit's own styling, nothing overridden to match the old look):

- **Help search:** the field is now the kit's boxed text field (an edge on all four sides, 8px
  radius) instead of an underline, and the search icon is smaller. The height (64px), the text size,
  the placeholder, the clear button, the "Search" button and the form behaviour are the same. The label is still for
  assistive technology only.
- **Accordion:** the questions are set in the kit's 14px label type instead of the 16px headline
  face, rows are 44px high, and the open and closed chevrons and the hairline between rows follow the
  kit. Each question is still inside an `h3`, both stay independent (any number open), the answers
  keep their links, and a closed answer is still in the page. The question no longer underlines while
  the pointer rests on it, it changes colour instead.

## Guest account drawer

`guest-drawer-820-{light,dark}`: the account drawer for a guest, with the auth section showing
"Create account" (the primary button, drawn by `ButtonLink`) and "Sign in". `before` is `main`
before the button change, `after` is this branch. The two are pixel-identical in both themes.

Where it is: the drawer opens from the header's account icon between 768px and 1023px. On a phone
(under 768px) the account is the bottom bar's Account tab and the footer's Account list, so there is
no drawer to open, and the hamburger menu has no auth section. An earlier version of this folder
had a `phone-menu` shot of the hamburger menu and said it showed "Create account"; it did not, so
those files are removed. The identity service is not running here, so the page's own request for
who is signed in was answered by the test browser with the guest response the service sends for a
visitor with no session (`{"account":{"kind":"guest",...}}`); nothing else is faked.
`GuestAuthSection` is covered by `art-mobile-auth-section.test.tsx` (anchor, href, `aria-disabled`
while busy, the "Opening…" label and the button classes).

## Result

This section is about the button and link pairs above.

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
