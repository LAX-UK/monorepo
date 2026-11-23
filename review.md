Verdict: SHIP

# Review: PR #1633, one theme module and toggle; Shop and lax.art adopt them (TCM-26)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 2.5 (Theme switch), PR 1: "marketing-ui: the theme module. Shop and lax.art adopt it." Wave 2.
  - The fix text asks for one shared theme module, key `lax_theme`, read cookie first, then storage, then the OS, and one toggle with the shared reveal.
  - Account's toggle and key migration (PR 2) and hosted sign-in (PR 3) are out of scope here, and the PR says so.
- Audit row: TCM-26 in `type-colour-motion.md` ("four storage schemes for one preference"). This PR removes two of the four (Shop cookie-first, lax.art storage-first). Bid and Account are untouched.
- Head reviewed: `6294b551` on `feat/marketing-ui-theme-module`. Merge base `b7ed45a8`. It merges cleanly with current `main` (`e6d97e6c`).
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 26 files (+421 / -383). New `packages/marketing-ui/src/theme/` (module, head script, toggle, tests), three new subpath exports, `axe-core` dev dependency. Shop and lax.art drop their copies and import the kit. Lockfile, Shop e2e helper, `verify-shop-architecture` list.

## Findings

1. **No visible change in either product. Measured, not assumed.**
   - I built `main` (`e6d97e6c`) and the branch, ran `next start` for Shop (`/`) and lax.art (`/legal`), and captured the same 16 shots on each: 1280px light, 1280px dark after pressing the toggle, a tight crop of the toggle in both themes, and 375px (touch) light and dark, with and without the phone menu open.
   - All 16 branch PNGs are byte-identical to the `main` PNGs (`cmp`).
   - The toggle's computed state is the same on both: 44 x 44px, `aria-label` "Switch to dark theme" / "Switch to light theme", `aria-pressed` false / true, colour `rgb(10,10,10)` light and `rgb(242,241,223)` dark, same class list.
   - No horizontal scroll at 375px (`scrollWidth` 375). No console errors, no hydration warnings, no page errors in any run.
   - The lax.art logo, Shop's aubergine accent and the fonts are untouched.
2. **Existing users keep their choice. The key move is safe.**
   - Old Shop and lax.art wrote `theme` (storage) and `lax_theme` (cookie). The branch writes `lax_theme` to both and still reads `theme` last (`packages/marketing-ui/src/theme/lax-theme.ts:19`, `:70`, and in the snippet at `:96`).
   - Measured in Chromium with only `localStorage.theme = "dark"` and no cookie: `html.dark` is set before `<body>` exists, on both products, and the toggle reads "Switch to light theme", pressed. Same as `main`.
   - After a press: cookie `lax_theme=dark`, storage `lax_theme=dark`, `theme` not written. Reload: dark before `<body>`, so no flash.
   - System dark with nothing chosen: dark before `<body>` on both. Same as `main`.
3. **One intended behaviour change on lax.art (no action needed).** Old lax.art read storage before the cookie. The branch reads the cookie first, as the plan asks.
   - Measured: cookie `lax_theme=light` with storage `theme=dark` gives dark on `main` and light on the branch. Shop is unchanged.
   - Both values were always written together by the old toggle, and the cookie is host-only, so a real visitor only reaches this state by hand. I would keep the plan's order.
4. **Head script and CSP are unchanged in kind.** `MarketingThemeScript` is the same static `dangerouslySetInnerHTML` script as before, with no user input. Neither app sets a nonce-based `script-src` on these pages; Shop's express checkout policy keeps `'unsafe-inline'` as before. `<html suppressHydrationWarning>` is still in both layouts. Shop still renders `class="dark"` on the server from the cookie (`apps/shop/src/app/layout.tsx:76`), now via `parseLaxTheme(LAX_THEME_COOKIE)`.
5. **Clean code: good.** Two identical toggles and two near-identical theme libs become one. The reading order lives in one place, and the tests run both `readLaxTheme()` and the inline snippet against the same table (cookie, storage, legacy key, OS, bad value, throwing storage). `lax-theme.ts` has no React or `@auction/ui` import. The toggle has an axe test. Shop's crash page now uses the same order too (it read the cookie only before), which is a small fix, not a regression.
6. **nit: `axe-core` is out of order in devDependencies** (`packages/marketing-ui/package.json:391`, between `@testing-library/jest-dom` and `@testing-library/react`). Move it below the `@types/*` entries. Biome doesn't sort `package.json`, so nothing catches it.
7. **nit (pre-existing, not introduced here): the toggle changes its name and also sets `aria-pressed`** (`marketing-theme-toggle.tsx:47-49`). A screen reader hears "Switch to light theme, toggle button, pressed", which says the same thing twice in two ways. The usual pattern is a fixed name ("Dark theme") with `aria-pressed`, or a changing name without it. It matches Bid and the old toggles exactly, so leave it for a later kit-wide change rather than diverge now.
8. **nit: the old `theme` key is never cleaned up.** It is harmless because it is read last. If you want it gone, `applyLaxTheme` could `removeItem(LAX_THEME_LEGACY_STORAGE_KEY)` after writing the new key. Not needed for this PR.

## Gates I ran

- `packages/marketing-ui`: `tsc --noEmit` PASS, `build` PASS (`dist/theme/*` emitted for the three new subpaths), `vitest run --maxWorkers=2 src/theme src/motion` PASS (11 files, 74 tests).
- `apps/shop`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS (129 files, 803 tests), `next build` PASS.
- `apps/art`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS (113 files, 867 tests), `next build` PASS.
- Guardrails on the branch, all PASS: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `ci:shop-architecture`, `ci:lax-ecosystem`, `ci:identity-boundary`, `ci:identity-extractability`.
- `pnpm exec biome check .` PASS (3 warnings, all in `packages/staff-ui/src/display/changes-table.contrast.test.ts`, not in this PR).
- PR CI: all 41 check runs succeed, including `static-checks`, `build`, `test`, all `web vitest` shards, `art-browser-gates`, `browser-gates`, `account-browser-gates` and `ci-result`.
- Captures: system Playwright Chromium, `chromium.launch()` with no options, `deviceScaleFactor` 1, reduced motion on so the reveal doesn't blur the shots. Both apps ran with `next start` from their production builds, with only the cross-product URL env vars set (no backend). Shop `/` and lax.art `/legal`, `main` then branch. Screenshots are not committed.
- Not run: the Shop e2e theme suite (needs the backend). Its helper now writes `lax_theme`, which the bootstrap reads first after the cookie.
