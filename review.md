Verdict: SHIP

# Review: PR #1632, the offline banner in Shop, lax.art and Account (CSW-58)

- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, group 4.4 (Offline and session expiry), PR 1: "marketing-ui: the offline banner, mounted in Shop, lax.art and Account (CSW-58)."
  - The fix asks to "Move Bid's offline hook and banner into `@auction/marketing-ui`, and mount them in every client root."
  - The visible-change risk is "Low. It only shows when offline."
- Audit row: CSW-58 (`components-states-words.md`). Only Bid told people they were offline. Shop, lax.art and Account just failed with a generic error.
- Head reviewed: `1b2d796d` on `feat/marketing-ui-offline-banner`. Merge base `b7ed45a8`. GitHub reports it mergeable with `main` (`e6d97e6c`).
- I reviewed this on my own. I ran every gate and took my own captures. Nothing on the PR branch was changed, and nothing was posted on the PR.
- Scope: 21 files (+291 −87).
  - `packages/marketing-ui` gains `src/connectivity/`: the port, the probe, the hook, the shell and the offline banner, plus three subpath exports and `axe-core` as a devDependency.
  - Three root layouts mount the banner: Shop, lax.art and Account.
  - Account's `globals.css` gets a top offset.
  - Bid's local copy is deleted, and Bid now uses the kit.

## Findings

No blockers and no bugs. The move is clean, and the banner behaves the same in all three new products.

1. **It matches the plan row.**
   - The Bid files moved with `git mv` (95% and 88% similarity). The one real change is that the hard-coded `/api/health` became a `probePath` argument. Ports are cached per path, so a page shares one set of checks.
   - Bid still passes `/api/health` (`BID_CONNECTIVITY_PROBE_PATH`), keeps the same test id and copy, and its live banners use the kit shell.
   - Shop, lax.art and Account each probe their own `/health/live`. All three routes exist. Shop's and lax.art's middleware skip `health`, and Account's middleware only matches `/account/*`.
   - The kit imports no app code. `lint:deps` and `lint:layers` pass.
2. **Checked in the real apps, in Chromium.**
   - How I captured: `next build`, then `next start` for Shop (`/terms`), lax.art (`/visit`) and Account (a 404). Each had only the env vars it needs to boot, and no backend.
   - For each page, I loaded it, took an online capture, then ran `context.setOffline(true)` and dispatched `offline`. I did this in light and dark at 1280px and 375px, which gave 24 captures, kept out of the repo.
   - Shop and lax.art:
     - The banner sits right under the header (top 109px on desktop, 57px on phones).
     - It's 33px tall on desktop and 49px at 375px, where the copy wraps to two lines.
     - The page content moves down by the banner's height. On Shop `/terms` the heading moved from 183px to 216px, so nothing is hidden underneath.
   - Account: the banner is at `top: 0`, and the header and `<main>` move down by its height (desktop 109 → 142px, phone 65 → 114px).
   - Every capture has `role="status"` and `aria-live="polite"`, Bid's exact copy, Outfit 12px, and no horizontal overflow at 375px.
   - Contrast, sampled from the pixels:
     - Light: white on red, 6.08:1 in Shop and 6.01:1 in Account.
     - Dark: `#690005` on pink, 6.92:1 and 6.99:1.
   - The colour is each app's own `--color-error` token, a status colour, not an accent. No navy, teal or aubergine is used, and no font or logo changes.
   - When the browser came back online, each product removed the banner and reset `--connectivity-banner-height` to `0px`. The probes went to `/health/live` only, and the banner showed about 2.9s after going offline (the 2.5s debounce plus the check).
3. **No unintended visible change.**
   - Online, `MarketingOfflineBanner` renders `null`.
   - Account's only CSS change is `padding-top: var(--connectivity-banner-height, 0px)` and a custom property, and nothing else in Account sets that variable. So online pages are unchanged: the online captures match the layout before the banner showed.
   - Bid: the shell's markup and classes are identical, apart from `cn` now coming from `@auction/ui`, which is how 100+ other marketing-ui files import it. Bid's `browser-gates` CI job, which runs the connectivity specs, passes.
   - I didn't capture Bid myself.
4. **nit (a11y, inherited from Bid): the live region arrives already filled.**
   - The banner mounts with `role="status"` and its text in one go (`marketing-offline-banner.tsx:19-28`). Several screen readers, NVDA and JAWS among them, often skip a live region that appears with content already in it.
   - The role satisfies WCAG 4.1.3 on paper, but the announcement isn't reliable.
   - This is Bid's behaviour moved as it was, so it isn't a regression.
   - Fix when convenient: keep an empty `role="status"` element mounted in the shell at all times, and put the message in it only when offline. Keep the visible bar conditional.
5. **nit: CSW-58 isn't fully closed by this PR.**
   - The audit row also names hosted sign-in, and the plan's 4.4 "Apps" list includes it. This PR row (Shop, lax.art, Account) leaves it out, and no 4.4 PR mounts the banner there.
   - Either add hosted sign-in to 4.4 PR 3, which already touches hosted-auth, or note in the plan why it's exempt. Don't mark CSW-58 closed until then.
6. **nit: the copy doesn't follow the new voice table.**
   - "You are offline. Some features may be unavailable until your connection returns." keeps Bid's wording.
   - The CSW-48 voice uses contractions ("You’re offline").
   - Keeping Bid unchanged was the right call for a move. Change it in one place later, in `MARKETING_OFFLINE_BANNER_MESSAGE` together with the Bid e2e text.
7. **nit: Account's sticky side nav (`top-8`) can sit about 1px under the banner while offline and scrolled.** The PR body already says so. It only happens offline. `top-[calc(2rem+var(--connectivity-banner-height,0px))]` on `AccountNav` would fix it.
8. **Tests are good.**
   - The port tests moved with the code, and there's a new test that the probe asks the path it's given with `no-store`.
   - The hook and banner tests cover: online by default with no check; offline only after a failed probe; staying online when the browser is wrong; the role, live and test-id contract; leaving on return; and an axe pass.

## Gates I ran

- `packages/marketing-ui`: `tsc --noEmit` PASS, `build` PASS, `vitest run --maxWorkers=2` PASS (113 files, 720 tests).
- `apps/shop`: `tsc` PASS, vitest PASS (130 files, 805 tests), `next build` PASS.
- `apps/art`: `tsc` PASS, vitest PASS (114 files, 869 tests), `next build` PASS.
- `apps/account`: `tsc` PASS, vitest PASS (122 files, 1,081 tests), `next build` PASS.
- `apps/web`:
  - `tsc` PASS.
  - vitest on `src/components/realtime`, `src/lib/connection`, `src/components/pwa` and `src/app` PASS (55 files, 328 tests). I didn't run the full suite.
  - `next build` PASS.
- Guardrails on the branch, all PASS:
  - `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`;
  - `lint:staff-legacy-shell`, `lint:staff-route-composition`, `lint:staff-list-template`, `lint:lib-admin-boundaries`;
  - `lint:datetime`, `lint:test-mocks`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`;
  - `ci:shop-architecture`, `ci:lax-ecosystem`, `ci:identity-boundary`, `lint:admin-capability-drift`, `lint:web-hop-links`;
  - `lint:web-barrel-imports`, `lint:bid-public-kit`, `lint:z-schema-transform`, `lint:seller-commission`;
  - `biome check .`: no errors, 3 warnings, all outside this PR.
- `pnpm install --frozen-lockfile`: PASS.
- PR CI: all 41 checks pass, including `browser-gates` (Bid), `art-browser-gates`, `account-browser-gates`, `static-checks`, `build`, `test` and every vitest shard.
- Owner rules: one LAX identity, no accent or font change, the lax.art logo is not touched, and the design is kept. PASS.

## Conflict resolution

After today's merges, `main` (`15093299`) conflicted with the PR. I merged `origin/main` into `feat/marketing-ui-offline-banner`: no rebase, no force push. The new head is `f73bd202`. Every conflict was additive, so the resolution keeps both sides:

- `apps/art/src/app/layout.tsx` and `apps/shop/src/app/layout.tsx`: this PR imports `MarketingOfflineBanner`; `main` (#1633) imports `MarketingThemeScript` and, in Shop, `LAX_THEME_COOKIE` / `parseLaxTheme` from the kit's theme module. Both imports stay. Both layouts still mount `<MarketingThemeScript />` in the head and `<MarketingOfflineBanner probePath="/health/live" />` in the body.
- `packages/marketing-ui/src/index.ts`: this PR's connectivity exports and `main`'s theme exports both stay, each in its own `export {}` block.
- `packages/marketing-ui/package.json` (merged automatically, but not valid): both sides added `"axe-core": "4.11.4"` to devDependencies, so the key appeared twice and biome reported `noDuplicateObjectKeys`. I kept one entry, in alphabetical order. Both sides' subpath exports (`./connectivity/*`, `./theme/*`) are present. `pnpm install --frozen-lockfile` passes against the merged lockfile.

Checks after the merge:

- tsc (`turbo typecheck` for marketing-ui, web, art, shop and account, 41 tasks): pass.
- Tests, `--maxWorkers=2`:
  - marketing-ui: 116 files, 736 tests, pass.
  - Bid web (realtime, connection, pwa, session-free cache): 42 tests, pass.
  - lax.art (layout and app): 129 tests, pass.
  - Account (app): 50 tests, pass.
  - Shop (app and theme): 23 tests, pass. On the first run, one unrelated test (`checkout-return-origin.test.ts`, Stripe return URLs) failed; it passed alone and on two full reruns.
- Lints: `biome check .`, the `turbo lint` for the same five packages, `lint:client-boundary`, `lint:deps`, `lint:ui-guardrails` and `lint:web-guardrails`: pass.
- Build (`turbo build` for the same five packages, 41 tasks): pass.
