Verdict: FIX FIRST

# Review: PR #1623, GlobalErrorPage and the shared error copy table (IDS-31, CSW-40, CSW-48)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 4.1 (Crash pages, route errors and maintenance), PR 1: "`@auction/ui`: `GlobalErrorPage` and the copy table. No visible change." Wave 2.
- The fix text asks for an inline-styled `GlobalErrorPage` with:
  - a product prop;
  - the LAX mark as inline SVG;
  - a plain `<main>` with an inner live region;
  - "Try again" and "Go to the {product} home page";
  - `lang="en-GB"`.

  It also asks for a copy table: contractions, no "Please", and "Try again in a moment."
- Audit rows: kit groundwork for IDS-31, IDS-32, CSW-39, CSW-40 and CSW-41, which the adoption PRs 4.1 PRs 2–3 close. CSW-48 (copy voice) gets its table here.
- Head reviewed: `b01f87e1` on `feat/ui-global-error-page`. Merge base `b7ed45a8`. It merges cleanly with `main`.
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 7 files (+481): `packages/ui` and the lockfile. `@auction/ui` gains a dependency on `@auction/branding`. No app adopts the component.

## Findings

1. **Blocker: `lint:client-boundary` fails, and so does the PR's own CI (`static-checks`, hence `ci-result`).**
   - Output: `packages/ui/src/lax/index.ts: GLOBAL_ERROR_PAGE_COLORS comes from the client module packages/ui/src/lax/global-error-page.tsx`.
   - The barrel (`src/lax/index.ts:114`) re-exports a plain value from a `"use client"` module. In a server component that value would be a client reference, not the object.
   - The PR body lists the lints it ran, and `lint:client-boundary` isn't one of them.
   - Fix: move `GLOBAL_ERROR_PAGE_COLORS`, and the copy helpers if you want, into a plain module, e.g. `src/lax/global-error-page-colors.ts` with no `"use client"`. Import it from the component and the test, and export it from there, or keep it internal. Only the test reads it, so it may not need to be public at all.
2. **Bug: the hover and pressed states never apply.** The PR says the `<style>` block holds "the hover, pressed and `:focus-visible` states". In Chromium they do nothing.
   - `primaryStyle` and `secondaryStyle` (`global-error-page.tsx:126-138`) set `background` inline.
   - The stylesheet rules `[data-ge-action="primary"]:hover{background:…}`, `:active` and the secondary `:hover` (lines 88-90) can't beat an inline declaration.
   - Measured with the built component rendered by `renderToString`: the primary button stays `rgb(24, 26, 26)` on `:hover` and on `:active`, where it should be `#323535` and `#000000`. The secondary link stays transparent on hover. The `:hover` match is confirmed `true`.
   - Only the focus ring works, because `outline` isn't set inline.
   - The jsdom test only checks that the CSS text contains `:focus-visible`, so it can't catch this.
   - Fix: move `background` (and the border colour, for symmetry) out of the inline styles into the stylesheet, e.g. `${ROOT} [data-ge-action="primary"]{background:var(--ge-fg)}` before the `:hover`/`:active` rules. Then add a test that the inline style doesn't set `background`, or check the hover colour in a browser.
   - This is a shared kit component every client product will render, so fix it before adoption copies it four times.
3. **Otherwise it matches the plan PR row for row.**
   - Product prop: `bid | shop | art | account`.
   - The plain LAX mark from `laxLockup("mark")`, `aria-hidden`, not the lax.art lockup, so the logo rule holds.
   - `<main id="main-content">` with `role="alert"` on an inner wrapper, and the actions outside the live region.
   - "Try again" calls `reset`. "Go to the {LAX_PRODUCT_NAMES} home page" is a plain anchor.
   - `lang="en-GB"`, `noindex`, `color-scheme`.
   - Ink and neutrals only, with no product accent.
   - The copy table uses contractions with curly apostrophes, never says "Please", and ends with one phrase, "Try again in a moment." Its not-found title, "We can’t find that page", matches group 4.2.
4. **Look, contrast and 375px: checked in Chromium.** I captured Bid, Shop, lax.art and Account in light and dark at 375px and 1280px (16 captures, plus the focus ring).
   - Text contrast:
     - Light: heading 17.5:1, sentence 6.6:1, primary button label 17.5:1, link 17.5:1.
     - Dark: heading 15.8:1, sentence 7.6:1, button 15.9:1.
   - The secondary edge is 3.35:1 in light and 3.80:1 in dark, which passes non-text AA (3:1).
   - No horizontal overflow at 375px. The design is calm and in the family. Fonts fall back to the branding stacks unless the app passes its `next/font` classes.
5. **Adoption note (not a blocker).** `htmlClassName` alone doesn't load Montserrat or Outfit. The `@font-face` rules come from the CSS of the module that calls `next/font`, and `global-error.tsx` replaces the root layout. Say in the prop's doc comment that `global-error.tsx` must import the app's font objects itself, so 4.1 PRs 2–3 don't ship Helvetica by accident.
6. **Overlap with #1622 (nit).** `lang="en-GB"` (line 158) and the tab title `` `${title} · ${LAX_PRODUCT_NAMES[product]}` `` (line 160) repeat #1622's `LAX_LANG` and `productPageTitle`. `GLOBAL_ERROR_PAGE_COLORS` is a third TS copy of the light/dark LAX text colours, next to #1622's `LAX_PAGE_THEME_COLORS` and its OG `INK`/`MUTED`. At least this one is pinned to `lax-system.css` by a test. Once #1622 is merged, rebase and use `LAX_LANG` and `productPageTitle`, so the plan's "one helper per choice" holds.
7. **Dependency direction is fine.** `ui → branding` adds no cycle (`lint:deps` and `lint:layers` pass), and every app that uses `@auction/ui` already depends on branding. `axe-core` is pinned to 4.11.4, the same as staff-ui.

## Gates I ran

- `packages/ui`: `tsc --noEmit` passes, `build` passes, `vitest run --maxWorkers=2` gives 92 files and 846 tests passed (the new axe test included).
- Guardrails on the branch:
  - **`lint:client-boundary` FAIL** (finding 1).
  - PASS: `lint:ui-guardrails`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `ci:shop-architecture`, `ci:identity-boundary`, `ci:identity-extractability`, and `biome check .`.
- PR CI: `static-checks` and `ci-result` fail. `build`, `test`, every `web vitest` shard, `art-browser-gates` and `account-browser-gates` pass.
- No app renders this yet, so there is no before/after for the products. That comparison belongs to 4.1 PRs 2–3.

## Across the four PRs (#1621, #1622, #1623, #1624)

- All four merge onto `main` together with no conflicts. This PR and #1624 both add `exports` to `packages/ui/package.json`, in different places, and the merge is clean.
- Combined tree: branding has 386 tests passing and ui has 853, `tsc` is clean, and LAX Account `next build` passes. The only failing lint is this PR's `lint:client-boundary`.
- Merge order: **#1622 → #1623 (after findings 1–2, and ideally 6) → #1621 → #1624.**

## Fixes after review

Head after fixes: `375ac373` on `feat/ui-global-error-page` (on top of `5e86d4c0`). Normal commits only, no force push.

1. **Finding 1, `lint:client-boundary`: fixed in `5e86d4c0`.** `GLOBAL_ERROR_PAGE_COLORS` lives in the plain module `src/lax/global-error-page-colors.ts` (no `"use client"`). The page, its test and the `lax` index import it from there. `lint:client-boundary` now passes.
2. **Finding 2, hover and pressed: fixed in `375ac373`.** The actions' `background` and `border` left the inline styles and moved into the page's stylesheet, as base rules ahead of the `:hover` and `:active` rules. The inline styles keep layout, type and text colour. No new visual design: the resting colours are the same values as before.
   - Measured in Chromium on the built component (`renderToStaticMarkup` of `dist`, then Playwright hover and mouse-down), all four products, 375px and 1280px:
     - Light: primary rest `rgb(24, 26, 26)`, hover `rgb(50, 53, 53)` (`#323535`), pressed `rgb(0, 0, 0)`. Secondary rest transparent with edge `#8a8d8d`, hover `rgba(16, 18, 18, 0.045)`.
     - Dark: primary rest `#ededeb`, hover `#ffffff`, pressed `#d6d6d4`. Secondary edge `#6e7272`, hover `rgba(255, 255, 255, 0.055)`.
   - The focus ring is unchanged.
   - New test: the inline styles of both actions set no `background`, `background-color`, `border` or `border-color`, and the base rules come before the state rules in the stylesheet.
3. **Finding 5, fonts: fixed in `375ac373`.** `htmlClassName`'s doc comment now says the classes alone don't load the fonts, and that `app/global-error.tsx` must import the app's `next/font` objects itself and pass their `.variable` classes, or the page ships in the fallback stack.
4. Not done here: finding 6 (reuse #1622's `LAX_LANG` and `productPageTitle`) waits for #1622 to merge, as the review says.

### Gates after the fixes

- `packages/ui`: `tsc --noEmit` passes, `build` passes, `vitest run --maxWorkers=2` gives 92 files and 847 tests passed (one new test).
- PASS: `lint:client-boundary`, `lint:ui-guardrails`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `lint:admin-capability-drift`, `ci:shop-architecture`, `ci:identity-boundary`, `ci:identity-extractability`, and `biome check` (no errors).
- Captures: Bid, Shop, lax.art and Account in light and dark at 375px and 1280px. They look the same as before the fix at rest. There's no horizontal overflow at 375px. The plain LAX mark is unchanged.
