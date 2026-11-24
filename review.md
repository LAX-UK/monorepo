Verdict: FIX FIRST

# Review of PR #1677: Bid opened offline shows a LAX page, not the browser's error (CSW-59)

Reviewed head: branch `fix/web-offline-page` at `3c7e54ca4`, against `origin/main` at `91d10ccfe`.

## Plan and audit match

- This is plan 4.4, PR 2: "Bid web: the service worker offline fallback (CSW-59)". The scope matches. The plan says to precache an offline page, and it does.
- The worker answers `mode: "navigate"` requests only, uses navigation preload, keeps one versioned cache and prunes older `lax-bid-offline-*` caches. Push, notification-click and subscription-change are untouched. That's a careful, minimal fetch handler: RSC fetches, data, images and Stripe are never intercepted.
- Generating `offline.html` from `offline-page.ts` (the kit's `GLOBAL_ERROR_PAGE_COLORS`, the branding mark, radius and product name), with a drift test, is a good way to keep a static file honest. The copy is consistent with the crash page: curly apostrophe, no "Please", "LAX Bid" from `LAX_PRODUCT_NAMES`.
- `/offline.html` is outside the middleware matcher (`.*\..*`), so auth redirects can't poison the cached copy. The style `'unsafe-inline'` is allowed anyway.

## Blocking

1. **A stray file named `apps/web/src/lib/pwa/undefined` is committed.** It's 31 lines and byte-identical to `public/offline.html`. It must be left over from an earlier run of the generator, when the output path resolved to `undefined`. The current test writes to `PUBLIC_FILE` correctly, and running the suite doesn't recreate it. Delete the file before merging.

## Should fix (here or as a named follow-up)

2. **Offline, the page falls back to Helvetica or Arial.** The font stacks name `"Outfit"` and `"Montserrat"`, but nothing offline can load them. Bid's `next/font` files have hashed URLs and aren't cached by the worker. In Chromium offline, the h1 and body render in the system sans (see the screenshots). Design rule 5 is "Montserrat and Outfit only". The two latin variable woff2 files in `packages/branding/fonts` are about 38 KB and 32 KB. Either precache them at a fixed public path in the same `install` step, with `@font-face` in the page, or inline them as base64. That keeps the page on brand for about 70 KB.
3. **If the precache fails, the whole worker fails to install, and push breaks with it.** `cache.add` rejects on any non-OK or network failure, and that fails `install`. On `main`, `sw.js` has no install step, so a transient failure on `/offline.html` (deploy race, CDN error) now also stops push notifications from updating for that user. Consider catching inside `waitUntil` and retrying the precache on the next `activate` or `fetch`, so the offline page stays best-effort and push stays reliable.
4. The worker is only registered for signed-in users (`PushBootstrap`), so a signed-out person who installed Bid still gets the browser error. The PR body says so. Record it against CSW-59 in the plan's verify list, or name a follow-up that registers the worker for installed (`display-mode: standalone`) sessions.

## Checks run (on the PR head)

- `apps/web`: `vitest run --maxWorkers=2 src/lib/pwa src/components/pwa`: 2 files, 11 tests pass (the real `sw.js` in a VM, the drift test and axe). `tsc --noEmit`: pass. `next build`: pass.
- `pnpm install --frozen-lockfile`: pass. The lockfile change is only `axe-core` 4.11.4 for `apps/web`, the same pin as `packages/ui`.
- `biome check` on the changed source files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:brand-name`, `lint:client-copy`, `lint:legal-names`, `lint:test-mocks`, `lint:compositor`, `lint:datetime`, `lint:web-barrel-imports`: all pass.

## Browser check (independent)

I served the PR's `public/sw.js` and `offline.html` from localhost, registered the worker, reloaded so the page was controlled, set the Chromium context offline, then navigated to a sale page. I did this at 375px (light) and 1280px (dark).

- Online navigation: 200 through the worker.
- Offline: the h1 is "You’re offline", at the original URL.
- "Try again" is 44px tall. Clicking it after going back online loads the real page at the same address.
- No horizontal overflow at 375px (0px). Light and dark follow the device setting with the crash page's colours. The LAX mark is the plain mark, unchanged.
- Fonts render as the system fallback (see point 2).

## Overlap with open PRs (#1657 to #1682)

- `apps/web/package.json` and `pnpm-lock.yaml` are shared with #1667 and #1674. `packages/ui/package.json` is shared with #1666 and #1679. I test-merged this PR with each on top of `origin/main`, and all merge cleanly.

## Fixes after review

Fixed on `fix/web-offline-page` at `c687f1da` (after merging `origin/main` in, no rebase).

1. **Stray `apps/web/src/lib/pwa/undefined`** (blocking): deleted.
2. **Offline page falls back to Helvetica or Arial**: `offline-page.ts` now inlines the two branding woff2 files (`montserrat-latin-wght-normal.woff2`, `outfit-latin-wght-normal.woff2`, the same files `src/app/fonts.ts` self-hosts) as `@font-face` data URLs, weight `100 900`, `font-display: swap`. The page is still one file and one cache entry (about 94 KB). `offline.html` was regenerated. New test: the committed page carries each face's exact bytes and asks for no other file (no `<link>`, no `src=`, no non-data `url(`). The colour and copy checks now skip the font bytes. In Chromium offline, `document.fonts.check` is true for both faces, and the h1 renders in Montserrat and the body in Outfit.
3. **A failed precache fails the worker's install, and push with it**: `sw.js` has a best-effort `precacheOfflinePage()` that catches every error and skips the fetch when the page is already kept. Install uses it, activate retries it after the preload step, and a navigation that loads online retries it through `event.waitUntil`. New tests: install resolves when the fetch fails; activate fills a missing page; activate still enables preload when the retry fails; an online navigation fills a missing page; nothing is fetched again once the page is kept.
4. **Signed-out installs don't register the worker**: recorded against CSW-59 in the plan's "Needs a browser check" table, naming the follow-up (register the worker for `display-mode: standalone` sessions). Registration itself is unchanged here, to keep the PR in scope.

Checks after the fixes: `vitest run --maxWorkers=2 src/lib/pwa src/lib/push src/components/pwa` (4 files, 27 tests pass), `tsc --noEmit` pass, `next build` pass, and `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:test-mocks`, `lint:staff-legacy-shell` all pass. Browser check (real `sw.js`, offline context) at 375px and 1280px, light and dark: "You’re offline" at the original address, both brand faces loaded, "Try again" 44px, no horizontal overflow. Screenshots not committed.
