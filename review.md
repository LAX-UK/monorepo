Verdict: SHIP

# Review: PR #1622, one helper each for titles, theme colour, language, manifest and social card (2.2 kit)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 2.2 (Page metadata), PR 1: "branding: the helpers above. No visible change." Wave 2.
- The plan names five exports: `productTitleTemplate(product)` ("%s · Product"), `laxViewport()` (theme colour from the shared surface tokens), `LAX_LANG = "en-GB"`, `laxWebManifest(product)`, and `laxOgImage(product)`, which draws Montserrat and the product's existing lockup.
- Audit rows (kit half only): IDS-5, IDS-6, IDS-7, IDS-9, IDS-10, IDS-11, IDS-27, IDS-28, IDS-30 and CSW-90. The app adoption PRs (2.2 PRs 2–8) close them.
- Head reviewed: `76db9d9d` on `feat/branding-page-metadata-helpers`. Merge base `b7ed45a8`. It merges cleanly with `main`.
- I reviewed this on my own. I ran every gate and drew the cards myself. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 10 files, all in `packages/branding`, +689/−0. No app file changes.

## Findings

1. **It matches the plan PR.** All five helpers are there, with the plan's names and output. The extras are small and each one serves an adoption PR:
   - `productPageTitle` (whole titles outside a Next template, and the card's alt text).
   - `laxThemeColorMetaTags` (see 4).
   - `laxManifestIcons`.
   - `loadLaxOgFonts`, on its own Node-only entry point, so the main index stays client-safe.

   Framework-free (no `next` or `react` import), narrow signatures, one options object each. No app adopts anything, so there's no visible change. A Shop or lax.art manifest stays owner-gated (IDS-11), as the PR says.
2. **Social cards: verified in a real renderer.**
   - I drew all eight cards through Next 15.5's `ImageResponse` with `loadLaxOgFonts()`: Bid, Shop, lax.art and Account, each as a product card and as a page card with a long title and a description.
   - Each lockup is the published SVG, unchanged. lax.art's lockup and ".ART" tag are untouched, so the logo rule holds.
   - Type is Montserrat 600 on the brand paper. The 3-line title wraps inside the card.
   - Contrast on the paper is AA: ink and `--lax-muted`, pinned by `og-image.test.ts`.
   - The TTF is a static instance of the Montserrat already shipped, under OFL, with no new family. That fits the Montserrat/Outfit rule.
3. **The font file survives a standalone build, but only because build and runtime share a path. Write this down before 2.2 PRs 6–7.**
   - I built a throwaway Next 15.5 app (`output: "standalone"`) with a route using `laxOgImage` and `loadLaxOgFonts`. It served a 200 PNG, and nft copied `packages/branding/og-fonts/montserrat-latin-600.ttf` into the standalone tree.
   - But webpack bundles `@auction/branding` and replaces `import.meta.url` with the **absolute build-time file URL**: `new URL(\`../og-fonts/${ad.file}\`, "file:///<build path>/packages/branding/dist/og-fonts.js")`.
   - That works today only because every app Dockerfile builds and runs in `/app` (`apps/{web,shop,art,account}/Dockerfile`, `WORKDIR /app` in both stages). A build in one path and a run in another would fail with ENOENT, and every card would then return a 500.
   - Not a blocker for a kit-only PR. Two suggestions:
     - Use a literal path (`new URL("../og-fonts/montserrat-latin-600.ttf", import.meta.url)`), so the bundler can treat it as an asset.
     - Have the first adoption PR fetch a card from its built standalone server in CI.
4. **`laxThemeColorMetaTags()` can't be called by the one consumer it's for.** Its doc says it is "for hosted sign-in's own HTML". But `packages/auth` may not import `@auction/branding`: identity extractability (`packages/auth/src/hosted-auth/tokens.ts:4`, `copy.ts:31`, `lockups.ts:7`). `laxFaviconLinkTags()`, the precedent the PR cites, has the same problem and has no caller outside tests. 2.2 PR 4 will need to vendor the two tags into hosted-auth and add a drift test, like the accent test in #1621. Either say that in the doc comment, or drop the helper and let PR 4 add the vendored copy and its drift test. Nit.
5. **Duplicate constants in the same package.**
   - `LAX_PAGE_THEME_COLORS = { light: "#ffffff", dark: "#121414" }` (`src/page-metadata.ts:60`) repeats `SITE_THEME_COLOR_LIGHT` / `SITE_THEME_COLOR_DARK` (`src/site.ts:47-48`), which Bid's `layout.tsx` and `manifest.ts` already use. Derive one from the other, so 2.2 PR 4 has one source to move Bid onto. Nit.
   - `og-image.ts:41-42` hard-codes `INK`/`MUTED` as "`--lax-fg` and `--lax-muted` in light". Unlike `LAX_PAGE_THEME_COLORS`, no test parses `lax-system.css` to keep them in step. #1623 adds a third TS copy of the same values (`GLOBAL_ERROR_PAGE_COLORS`). A small exported `LAX_LIGHT_TEXT`, or a shared test helper that reads the token from the CSS, would remove the drift risk. Nit.
6. **Nits.**
   - `package.json` exports both `./og-fonts` (the JS loader) and `./og-fonts/*` (the raw files). That works, but the shared prefix is easy to misread. `./og-fonts/files/*` or a comment would help.
   - `scripts/instance-og-font.py` is the repo's first Python build helper for branding. It's documented and only for regenerating the font, so it's fine. Keep it out of CI.

## Gates I ran

- `packages/branding`: `tsc --noEmit` passes, `build` passes, `vitest run --maxWorkers=2` gives 16 files and 377 tests passed.
- Guardrails, all PASS on the branch: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:seller-commission`, `ci:shop-architecture`, `ci:identity-boundary`, `ci:identity-extractability`, and `biome check .`.
- PR CI: `static-checks`, `build`, `test`, `ui-chromium`, all `web vitest` shards and `account-browser-gates` pass. `browser-gates` was still running when I checked.
- Screenshots: light, dark and 375px don't apply. No page changes, and a social card is a fixed 1200 × 630 image. The eight cards above are the visual check.

## Across the four PRs (#1621, #1622, #1623, #1624)

- All four merge onto `main` together with no conflicts. Combined tree: branding has 386 tests passing and ui has 853, `tsc` is clean, LAX Account `next build` passes, and all lints pass except #1623's `lint:client-boundary`.
- Overlap with #1623: its `GlobalErrorPage` hard-codes `lang="en-GB"` and "`${title} · ${product}`". Those are this PR's `LAX_LANG` and `productPageTitle`. Merge this one first, then have #1623 (or 4.1 PR 2) use them, so "one helper per choice" stays true.
- Merge order: **#1622 → #1623 (once fixed) → #1621 → #1624**, which is the plan's wave order. #1621 and #1624 depend on nothing else.
