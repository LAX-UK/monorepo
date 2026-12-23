# PR 1644: TCM-22, the app bars, the staff sidebar and the mega-menu

Harness renders, not live routes: the apps need back ends that are not available here. A small
page bundles the real components with esbuild (`EnquiryUploadField`, `MarketingLoadMore`,
`MarketingHorizontalRail`, `MarketingHeaderMegaNav` for Bid; `ApplicationWorkStep` for lax.art;
`ArtworkMediaField` and `StaffShell` for LAX Admin). Only the network and the router are stubbed:
`next/link` is a plain anchor, the uploads report a fixed percent and never finish. Each page
uses its app's real stylesheet (`apps/web/src/app/globals.css`, `apps/art/src/app/base.css`,
`apps/shop-admin/src/app/globals.css`), compiled with Tailwind 4. `before` swaps in the files
as they were at `20b1b7ee` (the PR head before these fixes), stylesheets included; `after` is
this branch. Captured in Chromium with Playwright at deviceScaleFactor 1, light and dark (`.dark`
on `<html>`), 900ms after the last change so nothing is mid-transition.

`{shot}-{width}-{theme}-{before|after}.png`:

| Shot | What it shows | Before vs after |
|---|---|---|
| `web-bars` (375) | Bid enquiry uploads at 3% (shown as 6%), 42% and 100%; load-more at 12/40 and 1/100; the rail scroll bar at the start and about half way | Same, except the 1/100 load-more bar: a 2px sliver before, a 5px square after (the kit's rule that a started bar shows at least as much fill as it is tall). The other differing pixels are single antialiased columns at fill ends (50 px in all) |
| `art-bars` (375) | lax.art application uploads at 37%, 2% and "checking" (full) | Same. The differing pixels are the four spinning upload icons, caught at another angle, and two 1px fill-end columns |
| `admin-bars` (375) | LAX Admin artwork media uploads at 42%, 2% and 100% | Same, apart from 28 antialiased pixels at fill ends |
| `web-mega-open` (1440) | The Bid header with the Artworks shelf open | Pixel-identical |
| `admin-shell-expanded` (1440, 375) | The staff shell, nav expanded (at 375 the nav is the drawer, closed) | Pixel-identical |
| `admin-shell-collapsed` (1440) | The staff shell, nav collapsed to the 56px rail | Pixel-identical |

No page scrolls sideways at 375 (`scrollWidth - innerWidth` is 0).

## Motion, frame by frame (`motion-samples.json`)

Read with `requestAnimationFrame` after the click, about 16ms apart, under `no-preference` and
`reduce`:

- **Staff sidebar, Expand.** Before: the column widens 56 → 240px over about 190ms
  (`transition-property: width`). After: it is 240px on the first frame (no transition), and the
  "Orders" name fades 0 → 1 over about 135ms. Under reduced motion it is 240px and fully opaque on
  the first frame, before and after.
- **Mega-menu, open.** Before: the shelf grows 49 → 175px while it fades
  (`grid-template-rows, transform, opacity`). After: it is 177px from the first frame and only its
  opacity and transform change (`transform, opacity`). Under reduced motion: no transition.
- **Progress fills.** Before: `width` over 150ms (enquiry, rail) or 300ms (load-more). After:
  `transform` over 200ms (`--lax-motion-enter`); `none` under reduced motion.
