# Bid home: Notable results, Departments in upcoming, artists work-first

Spec `docs/design/bid-home-ux.md` section 8, PR 5 (H7-H10, section 6 order).

Harness renders, not live routes (the app needs back ends that are not available here). A small
page bundles the real `HomeSectionsView`, the real section builders and the real lot card with
esbuild, over fixture sales and lots (made-up titles and artists, generated pictures). Only the
network and the router are stubbed (`next/link`, `next/image`, `next/navigation`). The page uses
`apps/web/src/app/globals.css`, compiled with Tailwind 4. Chromium with Playwright at
deviceScaleFactor 1, full page, light and dark (`.dark` on `<html>`), named
`{state}-{width}-{theme}.png` at 1440, 768, 375 and 320. No page scrolls sideways at any width.
The cover and the alerts band are not drawn (cover untouched; alerts out of scope).

- `between`: between seasons. Notable results first: eight lots in two rows of four (paintings
  capped at two), then Recent results, Selling, Departments, and Artists showing a work by each
  artist (the fourth artist has no work and falls back to the portrait).
- `upcoming`: three upcoming sales, then Departments right after Coming up, then Recent results.
