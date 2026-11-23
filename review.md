Verdict: SHIP

# Review: PR #1629, one account-menu skeleton, trigger label and LaxAvatar (IDS-22, IDS-23, TCM-16)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 2.3 (Header, logo, menus and phone bars), PR 4: "marketing-ui: one account-menu skeleton and trigger label (IDS-22, IDS-23). One `LaxAvatar` (TCM-16)." The group fix asks for `MarketingAccountEntry` with one menu skeleton, the label "Account menu, {name}", and one `LaxAvatar`.
- Audit rows:
  - IDS-22 (`identity-shell.md`): one skeleton, product items, then "LAX Account" with the same label everywhere, then "Sign out".
  - IDS-23 (`identity-shell.md`): one trigger label, "Account menu, {name}", from the kit.
  - TCM-16 (`type-colour-motion.md`): one `LaxAvatar`, Outfit 12/16 medium, `--lax-neutral-bg`, hairline ring, in every header, bar and shell.
- Head reviewed: `54f850c7` on `feat/marketing-ui-account-menu-avatar`. Merge base `b7ed45a8`. `main` is one commit ahead (`e6d97e6c`) and the branch merges cleanly with it.
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 20 files (+467 / −472). `packages/marketing-ui` (new `lax-avatar`, rewritten `marketing-account-menu`, `MarketingAccountEntry` gains `menu`), Shop and lax.art headers adopt `menu`, the Bid, Shop and lax.art phone bars adopt `LaxAvatar size="sm"`, lax.art's tablet button gets the shared label, and `docs/DESIGN_SYSTEM.md`. `axe-core` 4.11.4 is a new marketing-ui dev dependency.

## Findings

1. **Gap (should fix, here or in a named follow-up): lax.art's phone and tablet account sheet still has its own avatar and no "LAX Account" row.**
   - `apps/art/src/components/header/art-mobile-auth-section.tsx:119-125` draws a fifth avatar: `size-10`, `font-semibold`, `uppercase`, `bg-surface-container-high`. TCM-16 says one `LaxAvatar` "used by every header, bar and shell", and this sheet is part of the lax.art header below 1024px.
   - The same sheet lists My account, Enquiries, Favourites and Sign out, but not "LAX Account". From 1024px the dropdown now has "LAX Account" (I measured it, see 3). Below 1024px a signed-in lax.art visitor still has no link to LAX Account from the account control. IDS-22 asks for the same skeleton everywhere.
   - This PR now names the tablet button that opens this sheet "Account menu, {name}" (`art-account-entry.tsx:128`), so the name and the contents disagree with the desktop menu.
   - It is not a regression (main is the same), so I am not blocking on it. But the PR says TCM-16 and IDS-22 are closed, and they aren't for lax.art yet.
   - Fix: draw `<LaxAvatar person={{ displayName, email }} size="md" />` (or add an `lg` size if 40px must stay) in `AuthenticatedAuthSection`, and add a "LAX Account" link (`laxAccountUrl()`, label `LAX_ACCOUNT_MENU_LABEL`) after the account links and before Sign out. Add a test like the Shop one for the order.
2. **Expected visible change, measured (not a defect).** I rendered the PR and `main` side by side (method below).
   - Header avatar (32px): background `#e8e8e8` → `#f0f0ef` in light and `#383a39` → `#282b2b` in dark, plus a 1px inset hairline ring. Type stays Outfit 12px medium.
   - Phone bar avatar (24px): initials go from 10px/600/line-height 10px to 12px/500/16px, the same new background and ring. "AL" still fits inside 24px.
   - Shop menu: "LAX Account settings" → "LAX Account". lax.art menu: "LAX Account" is added between "LAX Shop" and "Sign out". The other rows, separators, 44px row heights and colours are identical to `main`.
   - Trigger names were already "Account menu, {name}" from the kit; they are unchanged and now come from `accountMenuLabel`.
   - These are what TCM-16 and IDS-22 ask for. No layout shift: trigger widths are identical (84.8px signed out, 97.7px signed in).
3. **Accessibility: passes.**
   - Signed-in trigger "Account menu, Ada Lovelace", signed-out "Account menu", lax.art tablet "Account menu, Ada Lovelace, new reply". Each menu row is a `menuitem` at 44px. The avatar stays `aria-hidden`, and the photo has `alt=""`.
   - Initials contrast: 15.7:1 light (`#1c170d` on `#f0f0ef`) and 12.4:1 dark (`#f2f1df` on `#282b2b`).
   - The new axe test runs on the closed and open menu. No motion was added.
4. **nit: the "hairline ring" is not the same ring in every product.** `ring-border-hairline` resolves per app: in Shop and lax.art it is a 60% mix (clearly visible, `rgb(212,213,217)` in light), in Bid it is `outline-variant` at 15% alpha, so on Bid's white header the ring is almost invisible. If TCM-16 means one look, use a LAX token (e.g. `ring-lax-line`) in `lax-avatar.tsx:21` instead of each app's `border-hairline`.
5. **nit: Shop's LAX Account link gains `rel="noopener noreferrer"`.** `MenuLink` draws every `external` link with it (`marketing-account-menu.tsx:60`), and LAX Account is always `external: true`. On `main` Shop's link had no `rel`. `noreferrer` on a same-tab link only drops the `Referer` header to LAX Account. Harmless unless LAX Account uses the referrer for a "back to Shop" link. If not, drop `rel` for same-tab links; it does nothing for them.
6. **nit: `MenuLink` is keyed by `href` (`marketing-account-menu.tsx:99`).** Two items with the same `href` would collide. Key by `href + label`, or by index, since the list is static.
7. **nit: `LaxAvatar` lives in `@auction/marketing-ui`.** The plan row says marketing-ui, so this is fine for this PR. But TCM-16 names `@auction/ui/lax` as owner, and `packages/staff-ui` has no dependency on marketing-ui, so the staff avatar can't adopt this component later without a new edge. Worth a line in the follow-up.
8. **Merge note with #1630.** Both PRs add `"axe-core": "4.11.4"` to `packages/marketing-ui/package.json` devDependencies at different lines. `git merge-tree` of the two heads is clean, but the merged file has the key twice (lines 391 and 396). Whichever merges second must drop its copy.
9. **Code and tests are clean.**
   - Two unused components (`MarketingGuestAccountMenu`, `MarketingAuthenticatedAccountMenu`) and three hand-built row sets (Shop, lax.art, plus the avatar copies) become one skeleton. Products pass data; the kit imports no app. `menuItems` stays only for Bid's switcher, as documented.
   - `buildArtAccountMenuItems` now feeds both the lax.art dropdown and the drawer list, and the drawer's "current" rule is kept (index > 0 instead of identity compare; tested).
   - Tests cover the order, the one LAX Account label, the email fallback in the name, sign-out posting the form, avatar type and tone, and axe. Shop and lax.art have app-level tests for their own lists and the tablet label.

## How I captured

No app can sign in here without the auth services, so I built a small harness.

- I bundled the PR's `packages/marketing-ui/src` (and, for the before state, `main`'s copy of the same folder plus the old Shop and lax.art row components copied verbatim from `main`) with esbuild into a client page. It renders `MarketingAccountEntry` signed out and signed in (menu open and closed), and `LaxAvatar` at both sizes.
- CSS is each app's real stylesheet compiled with `@tailwindcss/postcss`: Shop `base.css` + `elements.css` + `header.css` + `footer.css`, lax.art `base.css` + `footer.css`, Bid `globals.css`. Fonts are the repo's Outfit and Montserrat woff2 files.
- Playwright Chromium, `deviceScaleFactor` 1, light and dark (`html.dark`), at 375px and 1280px, for Bid, Shop and lax.art: 48 captures plus computed-style metrics. No horizontal scroll at 375px. Captures are kept out of the repo.

## Gates I ran

- `packages/marketing-ui`: `tsc --noEmit` PASS, `build` PASS, `vitest run --maxWorkers=2` PASS (112 files, 721 tests).
- `apps/shop`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS (130 files, 805 tests), `next build` PASS.
- `apps/art`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2` PASS (114 files, 871 tests), `build` PASS.
- `apps/web`: `tsc --noEmit` PASS, `vitest run --maxWorkers=2 src/components/layout src/lib/navigation` PASS (88 files, 731 tests), `next build` PASS (with `--max-old-space-size=6144`).
- Guardrails, all PASS: `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:web-hop-links`, `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:datetime`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `ci:shop-architecture`, `lint:lib-admin-boundaries`, `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:z-schema-transform`, `lint:seller-commission`, `lint:admin-capability-drift`, `ci:lax-ecosystem`, `ci:identity-boundary`, and `biome check .`.
- PR CI on `54f850c7`: all 41 check runs pass, including `static-checks`, `build`, `test`, every `web vitest` shard, `browser-gates`, `art-browser-gates`, `account-browser-gates` and `ci-result`.
- Owner rules: no accent change (avatar and menu use neutrals only), fonts stay Outfit, the lax.art logo is not touched, and one LAX Account label everywhere the kit menu is used.
