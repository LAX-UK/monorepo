Verdict: SHIP

# Review: PR #1668, "merchandise errors and loading use the catalogue error state and skeleton (CSW-43)"

Reviewed head `c0e70fe0` (merge-base `2167ab99`). It merges cleanly onto current `origin/main` (`d2b23256`, 2 commits ahead).

## Summary

This is exactly plan group 4.1, PR 6: "Shop: merchandise error and loading on `CatalogueRouteError` and `ShopRouteLoading` (CSW-43)". Two route files each drop a bare heading and sentence for the existing Shop components that the artworks, artists and categories routes already use. There's no new abstraction, no duplicated code and no change to any shared component.

CSW-43 named three problems: no retry, no way back, and an unstyled page. All three are gone.
- With the flag off, nothing changes, because the layout still answers 404.
- With it on, the merchandise error and loading look like every other Shop catalogue route.
- The Shop accent, the components, the fonts and the logo are the existing ones.

## Findings

### Blocking

None.

### Non-blocking

- **N1. The error title adds a third phrasing.** The sibling catalogue titles are "Artists temporarily unavailable" and "Categories temporarily unavailable" (`artists/error.tsx`, `categories/error.tsx`), and "Editions are unavailable right now" (`artworks/error.tsx`, `catalogue-states.tsx:109`). The PR uses "Merchandise isn’t available right now". "Merchandise is unavailable right now" would match the newest pattern. The shared route-error adoption (4.1 PR 4, Shop step) will rewrite these titles from the copy table anyway, so this isn't worth a round trip.
- **N2. Errors aren't reported yet.** `MerchandiseError` takes only `reset` and drops `error`, so nothing goes to Sentry and there's no reference line. The sibling catalogue routes do the same today. CSW-50 and CSW-51 are 4.1 PR 5 ("Shop, lax.art and Account: `useReportRouteError` and the reference line"), so leave this here, but make sure that PR includes `merchandise/error.tsx`.
- **N3. The loading skeleton and the page don't line up.** The catalogue skeleton draws a filter row and a card grid. The merchandise index page is still a plain `<h1>` and `<ul>`, so there's a layout shift when the page arrives. That's outside CSW-43 (the row names error and loading only) and it's behind a flag. When the merchandise page gets its real catalogue layout, the skeleton will match.
- **N4.** `CatalogueRouteError`'s sentence still says "We could not…" rather than "couldn’t", the CSW-48 voice. That's shared and pre-existing, and it's fixed with the copy table adoption.

## Verification (run by the reviewer on the PR head)

- `apps/shop`: `vitest run --maxWorkers=2`. 131 files and 814 tests pass, including the 3 new tests in `merchandise-states.test.tsx`.
- `apps/shop`: `tsc --noEmit` is clean. `turbo run build --filter=@auction/shop` builds 17 tasks, including `next build`, and `/merchandise` builds.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `client-boundary`, `layers`, `web-guardrails`, `client-copy`, `brand-name`, `test-mocks` and `compositor` all pass.
- Visual check: I rendered the real `merchandise/error.tsx`, `merchandise/(index)/loading.tsx` and, for comparison, `categories/error.tsx` server-side under Shop's full stylesheet stack (the same imports as `layout.tsx`, compiled with Tailwind 4). I shot them in Chromium at 1280px and 375px, light and dark.
  - Error: the askew plate in the Shop aubergine, then the h1, the sentence, "Try again" and "Browse artworks". At 375px the buttons are full width. It's the same composition as the categories error.
  - Loading: the catalogue skeleton (title bar, filter bars, card grid).
  - There's no horizontal scroll in either theme, and no navy.
- axe in the browser (WCAG 2.0–2.2 A/AA, contrast included) on the error page and the loading page found no violations in light or dark at either width.
- Not run: Shop e2e, and the † check on test. The flag is off there, which the PR also notes.
