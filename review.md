Verdict: FIX FIRST

# Review: PR #1650, "LAX Shop's crash page is the shared GlobalErrorPage" (IDS-32, CSW-40)

- PR head: `8bbaebfb` (branch `fix/shop-global-error`), base `8b8c310a`. Reviewed against `origin/main` at `1edf444b`.
- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §4.1 "Crash pages, route errors and maintenance", PR 3: "Bid, Shop and lax.art: adopt `GlobalErrorPage`, which fixes the landmark (IDS-32, CSW-40, CSW-41)". There is also a recheck note for CSW-40 at line 78: "Shop's still uses `shop-*` classes".
- Audit rows: `identity-shell.md:44` (IDS-32), `components-states-words.md:52` (CSW-40) and `:53` (CSW-41).

## Summary

The product change is correct and small. `apps/shop/src/app/global-error.tsx` now renders the kit's `GlobalErrorPage` with `product="shop"` and passes the app's `next/font` variables. That gives LAX Shop the same crash page as the rest of LAX: `lang="en-GB"`, the LAX mark, a plain `<main>` with an inner `role="alert"`, the shared copy, and Montserrat/Outfit loaded by the page itself. The page still reports to Sentry. I rendered it in Chromium and it looks right.

**The new test breaks CI.** The `test` job, and with it `ci-result`, fails on this PR: 15 tests in 13 unrelated Shop test files fail. The cause is the new test file. It writes the whole document with `document.open()` / `document.write()`, and in Shop's CI test mode that leaves later files with an empty `<body style="">`. I reproduced this locally and confirmed a fix. So the verdict is FIX FIRST, but the fix only touches the test file.

## Is it a legitimate split of plan PR 3?

Yes.
- Plan PR 3 covers three apps. This PR does the Shop part. lax.art is #1649 and Bid follows. The PR body says it closes "IDS-32, CSW-40 (Shop part)".
- It does not claim CSW-41. That row is Bid's `<main role="alert">`, and Shop already had a plain `<main>`. Not claiming it is correct.
- IDS-32 ("the three global-error pages look different") and CSW-40 (Shop + Bid) are only fully closed once Bid adopts the page. This PR claims them only in part, so the claim is honest.
- **Process risk:** the commit and PR title say "(IDS-32, CSW-40)" without "Shop part". Make sure the audit tracker does not mark either row closed when this PR merges. They should close with the Bid PR.

## Findings

### Blocking

1. **The new test pollutes later Shop test files in CI.** File: `apps/shop/src/app/global-error.test.tsx:14-21`, in `loadPage()`, which does `document.open(); document.write(...); document.close()`.
   - In CI, `apps/shop/vitest.config.ts:29-41` runs every file in one fork (`CI` set, `singleFork: true`, `fileParallelism: false`). After this file has run, later jsdom files render into a document that testing-library cannot see.
   - Logged failures include `artworks/[slug]/not-found.test.tsx`, `basket/page.test.tsx`, `checkout/shop-checkout-steps.test.tsx`, `header/shop-header.test.tsx` and `checkout/guest-order-link-request.client.test.tsx`.
   - CI run: https://github.com/LAX-UK/monorepo/actions/runs/45263136373/job/138004537926
   - Local reproduction with `CI=1 vitest run` in `apps/shop`:
     - PR as is: **13 files / 15 tests failed**, 791 passed.
     - Same run with only `global-error.test.tsx` excluded: 129/129 files and 803/803 tests passed.
   - The PR body says "130 files, 806 tests pass". That is true only in local parallel mode, where every file gets a fresh worker.
   - **Fix (verified):** render the way the kit's own test does (`packages/ui/src/lax/global-error-page.test.tsx:23-26`):

     ```tsx
     import { render } from "@testing-library/react";
     function loadPage() {
       render(<ShopGlobalError error={Object.assign(new Error("boom"), { digest: "abc" })} reset={vi.fn()} />, {
         container: document as unknown as HTMLElement,
       });
     }
     ```

     With that change, `CI=1 vitest run` passes 130/130 files and 806/806 tests. The assertions and the axe check stay as they are. I tried this locally and then reverted it; the PR branch is untouched.
   - The same `document.write` helper is in lax.art's #1649 (`apps/art/src/app/global-error.test.tsx`). Fix it there too.

### Non-blocking

2. **The page no longer follows a visitor's saved LAX theme.**
   - On main, the Shop crash page used `laxThemeIsDarkInBrowser()`, which reads the saved theme cookie or storage, falling back to the device setting. Shop's header has a theme switch (`apps/shop/src/components/header/shop-header.client.tsx`).
   - The kit page only uses `@media (prefers-color-scheme: dark)` (`packages/ui/src/lax/global-error-page.tsx:72-73`). Someone who chose dark on a light-mode device, or the reverse, now sees the crash page in the device's scheme.
   - This follows the kit as designed in #1623, and Bid and lax.art never honoured the saved theme. But for Shop it is a small visible change the PR body does not call out ("following the device's light or dark setting").
   - Suggested follow-up in the kit, not in this PR: also honour the saved choice, for example with an inline pre-paint script or a `:root.dark` / `:root.light` override in `STYLESHEET`.

3. **The test does not show that Sentry reports once.** The PR body says the page "still reports to Sentry once". The test mocks `@sentry/nextjs` but never asserts on it, and `renderToStaticMarkup` does not run effects anyway. The `render()` fix above does run effects, so one extra line would cover it: `expect(Sentry.captureException).toHaveBeenCalledTimes(1)`.

4. **Small visible changes.** These were checked against the screenshots and are all intended by the plan:
   - The heading is now Montserrat 28/36 semibold. Before it was the Shop `h1` style, a light-weight display face at about 18px.
   - The body copy changes from "We could not load the shop. Try again or return home." to "We couldn’t load LAX Shop. Try again in a moment."
   - The secondary action changes from "Return home" to "Go to the LAX Shop home page".
   - The LAX mark is added.
   - The primary button was already ink on main (black in light, off-white in dark), so "actions are now ink, not Shop's commerce button" has almost no visible effect. The cream `--color-cta-on` text becomes white.

5. **Code quality is fine.**
   - The page component is now just Sentry reporting plus the kit call. It has no stylesheet imports, which removes the coupling to `base.css`, `catalogue.css` and `elements.css`.
   - Imports go through the public `@auction/ui/lax` barrel.
   - The `axe-core` pin matches the kit's (4.11.4), and the lockfile diff is only that entry.
   - The doc comment explains why the fonts are imported here.

## Accessibility (rendered in Chromium; values measured)

| Check | Result |
|---|---|
| `lang` | `en-GB` (was `en`) |
| Landmark | One plain `<main id="main-content">`, no `role`. The live region is an inner `<div role="alert">` holding the h1 and the sentence only. The actions are outside it. |
| Headings | One `h1`, "Something went wrong". Title: "Something went wrong · LAX Shop" |
| Names | button "Try again" (`type="button"`); link "Go to the LAX Shop home page" → `/` (a plain anchor, so a full page load) |
| Focus | The first Tab lands on "Try again" with a 2px solid outline in the text colour plus an offset, in both schemes (see the `-focus` shots) |
| Target size | Both actions are 44px high |
| Contrast, light | Text 17.5:1; muted sentence `#5b5e5e` 6.6:1; button text 17.5:1; secondary border `#8a8d8d` 3.35:1 (non-text, passes ≥3:1) |
| Contrast, dark | Text 15.8:1; muted `#a4a7a7` 7.6:1; button text 15.9:1; border `#6e7272` 3.8:1 |
| Axe (jsdom, WCAG 2.2 AA tags, contrast off) | 0 violations (PR test) |
| 375px | `scrollWidth` 375 = `clientWidth` 375 in light and dark. No horizontal scroll. The actions wrap onto two rows. |
| Fonts | Montserrat (h1) and Outfit (body) only; both loaded |

## Consistency with lax.art and Bid

- lax.art's #1649 is identical in shape: same component, same `htmlClassName` font wiring, same Sentry effect and same test. Only `product="art"` differs. Together the two PRs give one LAX crash page.
- Bid (`apps/web/src/components/app/global-error-shell.tsx`) still has its own page on main, with `<main role="alert">` and Tailwind classes. It is out of scope here and is the remaining part of plan PR 3 (and of CSW-41).

## Gates

| Gate | Result |
|---|---|
| CI (head `8bbaebfb`) | **`test` failed** (`@auction/shop#test`, 15 failures) and so did **`ci-result`**. The other 39 checks passed and `art-browser-gates` was skipped. That includes build, static-checks, browser-gates, shop-v1-phase-smoke (4 jobs), docker-images (shop), web vitest 8/8 and shop-api vitest 4/4. |
| `vitest run` in apps/shop, CI mode (`CI=1`, one fork) | **13 files / 15 tests failed**, 791 passed (806 total) |
| Same, with the PR's new test excluded | 129/129 files, 803/803 tests passed |
| Same, with the suggested `render()` fix applied (not committed) | 130/130 files, 806/806 tests passed |
| `vitest run --maxWorkers=2` in apps/shop (local mode) | 129/130 files, 805/806 tests. The one failure is a 5s timeout in `checkout-return-origin.test.ts`: the machine was under load, and that file is unrelated and passes in CI mode. |
| `tsc -p tsconfig.json --noEmit` (apps/shop) | Pass (exit 0) |
| `turbo build --filter=@auction/shop --concurrency=1` | Pass, 17/17 tasks (`next build`, Next 15.5.9) |
| `biome check` on the 3 changed source files | Pass ("Checked 3 files", no fixes) |
| `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `staff-legacy-shell` | All 14 pass (exit 0) |
| `pnpm install --frozen-lockfile` | Pass |
| `git merge-tree --write-tree origin/main pr1650` | Clean (exit 0). The branch is 4 commits behind main. |

## Screenshots (`review-shots/`)

How these were made:
- I could not run the real app: Shop needs its back ends, and a root-layout crash can't be triggered without adding a fault.
- Instead, both versions of `global-error.tsx` were bundled with esbuild and rendered with `renderToStaticMarkup`. Main's file came from `origin/main` and the PR's from `8bbaebfb`. The bundle stubbed `./fonts`, `@sentry/nextjs` and `next/link`, and used the real `@auction/ui` and `ShopCommerceButton`.
- For "before", I compiled main's three imported stylesheets (`base.css`, `catalogue.css`, `elements.css`) with Tailwind v4/PostCSS, injected them, and applied the `.dark` toggle the old page did from the device setting.
- Both versions get Montserrat/Outfit from `packages/branding/fonts`, standing in for `next/font`.
- Shots are from Playwright Chromium at DPR 1.

| | Light | Dark |
|---|---|---|
| Before, 375 | `shop-global-error-before-light-375.png` | `shop-global-error-before-dark-375.png` |
| After, 375 | `shop-global-error-after-light-375.png` | `shop-global-error-after-dark-375.png` |
| Before, 1280 | `shop-global-error-before-light-1280.png` | `shop-global-error-before-dark-1280.png` |
| After, 1280 | `shop-global-error-after-light-1280.png` | `shop-global-error-after-dark-1280.png` |
| Focus (first Tab), 375 | `*-light-375-focus.png` | `*-dark-375-focus.png` |

## Not verified

- The real crash path in a running Shop (root layout throwing in `next start`), so I did not see how `next/font`'s `@font-face` is actually emitted on that page. The harness stands in for it, and the build passes.
- The saved-theme behaviour (finding 2) was checked by reading the code, not in a browser with the cookie set.

## Fixes after review

Pushed to `fix/shop-global-error` as `2ae6e79d` (normal commit on top of `8bbaebfb`).

1. **Test pollution (blocking): fixed.** `global-error.test.tsx` no longer uses `document.open()` or `document.write()`. It renders with `render()` into the document of its own `<iframe>` (`container` is the frame's document and `baseElement` is its `<html>`). After each test, `cleanup()` runs and the frame is removed, so the shared test document is never touched. A test checks this: after cleanup the shared document has no `main`, no `data-lax-global-error` and no `lang="en-GB"`. axe runs inside the frame's own window, because axe only accepts nodes from its own realm. The test also asserts that axe passed `html-lang-valid`, `document-title`, `button-name` and `link-name`, so it really checked the page and not an empty frame.
   - `CI=1 vitest run` in `apps/shop` (one fork, the CI setting): **130 of 130 files, 811 of 811 tests.**
   - `vitest run --maxWorkers=2`: 130 of 130 files, 811 of 811 tests.
2. **Saved LAX theme: restored.** `GlobalErrorPage` takes an optional `scheme` (`"light" | "dark"`). When it is given, the stylesheet uses only that scheme's colours (`color-scheme` and `<meta name="color-scheme">` match). When it is not, the page follows the device as before, so lax.art and Bid are unchanged. Shop's `global-error.tsx` reads the visitor's saved choice with `readLaxTheme()` (cookie, then storage, then legacy storage) in a `useLayoutEffect`, before the first paint, as the old page did. With nothing saved, the page keeps following the device's setting, live. Kit tests cover both schemes, and Shop tests cover a saved dark theme, a saved light theme and no saved theme. lax.art has a theme switch too (#1633), so #1649 can pass `scheme` the same way.
3. **Sentry once: asserted.** `expect(Sentry.captureException).toHaveBeenCalledTimes(1)`, called with the error. The browser harness below also counted exactly one call.
4. **Intended visible changes kept:** Montserrat 28/36 heading, the shared sentence, "Go to the LAX Shop home page", the LAX mark and the ink actions.

### Screenshots (`review-shots/shop-global-error-fixes-*.png`)

Taken in Chromium at DPR 2. I bundled the PR's `global-error.tsx` with esbuild, stubbing only `./fonts` and `@sentry/nextjs`, and rendered it client side with `createRoot(document)`, so the layout effect runs. Montserrat and Outfit come from `packages/branding/fonts`.

| Shot | Device | Saved theme | Page | `scrollWidth` = `clientWidth` |
|---|---|---|---|---|
| `light-1280` | light | none | `#ffffff` | 1280 |
| `dark-1280` | dark | none | `#121414` | 1280 |
| `light-375` | light | none | `#ffffff` | 375 |
| `dark-375` | dark | none | `#121414` | 375 |
| `saved-dark-on-light-device-375` | light | `lax_theme=dark` | `#121414` | 375 |
| `saved-light-on-dark-device-375` | dark | `lax_theme=light` | `#ffffff` | 375 |

Every shot has `lang="en-GB"`, an h1 in Montserrat and exactly one Sentry call. No shot scrolls sideways at 375px; the actions stack.

### Checks (at `2ae6e79d`)

| Check | Result |
|---|---|
| `vitest` apps/shop, `CI=1` and `--maxWorkers=2` | 130 of 130 files, 811 of 811 each |
| `vitest` packages/ui `src/lax` | 38 files, 419 pass |
| `tsc --noEmit` apps/shop, packages/ui | clean |
| `turbo run build --filter=@auction/shop` | 17 of 17. The only warning is the existing Prisma/OpenTelemetry "critical dependency" notice. |
| `biome check` on the 4 changed files | clean |
| `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `staff-legacy-shell` | all 14 pass |
