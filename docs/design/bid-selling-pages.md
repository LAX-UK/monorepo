# lax bid selling pages

How `/sell` and the department pages (`/sell/watches`, `/sell/prints`, `/sell/motor-cars`,
`/sell/estate`, `/sell/corporate`) are put together. Not covered: `/sell/how-to-sell`,
`/sell/private-sales`, the buy pages, Home, sale and lot pages.

## One order

Every selling page renders `SellPageTemplate`, explain first and prove after:

1. **Promise**: the shared `MarketingPageTitle` on the page's cover, breadcrumb inside it, "Sell a
   work" as the main action and "Talk to a specialist" beside it. A department's next consignment
   deadline is one line of the title's `meta`.
2. **How it works** (`SellSteps`).
3. **What we sell** on `/sell` (`SellDepartmentTiles`) or **What to prepare** on a department page
   (`SellPrepare`, each department's own bullets).
4. **What it costs** (`SellFees`).
5. **Proof** (`SellProof`): Recently sold, one row of four (a swipe row below `lg`) with "All
   results"; on a department page only its own department, then On sale now as a compact row.
6. **People**: `MarketingGalleryTeamBand` titled "Our specialists" with the gallery's phone, email,
   address and hours (`GALLERY_CONTACT`). It names no one.
7. **Questions**, 8. **Closing action**.

Department pages share one template (`SellDepartmentView`); a department supplies only words.

## Covers

`sellCoverView` (`lib/sell-pages/sell-cover.ts`) runs the domain's `resolvePageCover` and shapes
the answer for the title. The order is: staff pick (Bid admin, Page pictures) → the department's
picture (`categories.hero_image_key`) → the latest sold lot with a picture (always an object) →
the plain title. A hatched band is never drawn.

| Page | Look |
| --- | --- |
| `/sell` | the staff pick, in the look staff chose, credited to its lot with a link |
| Wall departments (prints; paintings, photography, digital art, mixed media and drawings, which have no page yet) | photo |
| Object, product, document and showcase (watches, motor cars) | object: text left, whole object on the paper mat right, never cropped; the object sits above the title on a phone |
| Estate, corporate (no category) | plain |

A photo uses the lax art Paintings band values (500px / 320px, 40% hero scrim, no blur, centred
title, white buttons) through `MarketingPageTitle variant="photo"`. The header turns transparent
over it through `BidHeroSignal` (`bidRouteMayHaveHero` lists `/sell` and `/sell/*`). A photo cover
is pulled up under the header with `underHeader`, so the picture starts at the top of the page.
When the picture fails, the title turns plain and `SellPageTemplate` adds the space under the
header back, so the plain title never sits beneath it.

### Fallbacks

- No cover, or no media base to build the picture address: plain title (`coverTitleView`).
- The picture fails in the browser: the title turns plain in CSS (`data-title-picture-failed`).
- The staff pick's lot cannot be read, is unsold or is run on ATG: the pick shows with no credit.
- Focal point and phone crop of a staff pick are stored but not yet drawn: the title centres.

## Proof rules

- Recently sold needs four sold works with a picture; with fewer the row is left out.
- On sale now appears only when the department has lots on sale; there is no empty message.
- Estate and corporate have no category, so no proof rows.
- The department loader (`loadDepartmentEvidence`) skips sold works without a picture before it
  limits the row.

## /sell tiles

Each department tile is one link: its selling page, or the form with the department chosen.
Picture = the department's `hero_image_key` on the paper mat; none shows the quiet placeholder.
Jewellery and handbags stay hidden (`hidden` in `sell-departments.ts`). Estates and corporate are
the line "Selling a collection or for a company?" under the tiles.
