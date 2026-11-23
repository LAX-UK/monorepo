Verdict: SHIP

# Review of PR #1627: fix(marketing-ui): the LAX logo keeps the brand's light cream in dark

Head `83fff8efc` (branch `fix/marketing-ui-logo-brand-cream`). Reviewed as merged onto current `origin/main` (`e6d97e6c9`).
The diff changes two files: `packages/marketing-ui/src/marketing-header.css`, where the dark `.lax-logo` colour moves from `var(--color-on-surface)` to `var(--brand-light-cream)`, and a new test `src/lax-logo-colour.test.ts`.

## Hard rule: the lax.art logo must never change. It does not.

### 1. Compiled CSS on main and on the head merged into main
I compiled each app's real CSS entry files with Tailwind 4 (`@tailwindcss/postcss`) in the same order the root layout imports them:
- Bid: `apps/web` `globals.css`
- Account: `globals.css`
- lax.art: `base.css` and `footer.css`
- Shop: all 14 files `layout.tsx` imports

Script: `review-tests/compile.cjs`. The full diff of the compiled output between main and head:

| App | Compiled CSS diff |
|---|---|
| Bid (apps/web) | 1 line: `html.dark .lax-logo` color `--color-on-surface` → `--brand-light-cream` (unlayered) |
| Shop | the same 1 line (inside `@layer base`) |
| lax.art | the same 1 line (inside `@layer base`) |
| Account | **no diff** (it does not import `marketing-header.css`) |

The `next build` of lax.art and of Shop on the merged tree succeeds. Both emitted bundles contain `html.dark .lax-logo{color:var(--brand-light-cream)}` and `--brand-light-cream:#f2f1df`.

### 2. Is `--brand-light-cream` defined everywhere `marketing-header.css` loads?
Yes, with the value `#f2f1df`. That is the same value `--color-on-surface` resolves to in dark in every app that loads the file:
- `marketing-header.css` is imported only by `apps/web/src/app/globals.css`, `apps/shop/src/app/base.css` and `apps/art/src/app/base.css`. Each of those entries imports `@auction/branding/brand-primitives.css` earlier in the same file, which defines `--brand-light-cream: #f2f1df` on `:root`.
- Shop's `global-error.tsx` imports the same `base.css`, so the error route has it too.
- Every root layout and nested layout of web, shop and art goes through those entries. No route or layout loads the header CSS without the primitives.
- Every declaration of `--color-on-surface`, `--brand-light-cream`, `--color-brand-light-cream`, `--color-brand-900` and `--color-hero-foreground` in the compiled CSS is listed by `review-tests/sel.cjs`:
  - **lax.art and Shop**: `--color-on-surface` is set only on `:root` (#1c170d) and `html.dark` (`var(--color-brand-light-cream)`, which is `var(--brand-light-cream)`, #f2f1df). No scoped override exists that a `.lax-logo` could sit under. No TSX in art, shop, marketing-ui or ui sets `--color-on-surface` inline. So the old and new dark values are identical everywhere a `.lax-logo` can render.
  - **Bid**: there are scoped overrides (`[data-staff-ui]`, `[data-workspace-shell]` → `--lax-fg`; `header[data-hero-pending]` → hero foreground). Bid renders **no** `.lax-logo` element, though (see finding 1), so these cannot change any logo.
- There is no undefined-variable fallback to `currentColor` or black anywhere.

### 3. Specificity, order, and how dark mode is switched
- Dark mode is class based in all four apps: `@custom-variant dark (&:where(.dark, .dark *))` and `html.dark` token blocks. `marketing-header.css` has no `prefers-color-scheme` rule for the logo, and the PR adds none.
- The PR changes only the value. The selector, its specificity (0,1,2) and its position are unchanged:
  - `[data-header-tone="on-dark"] .lax-logo` and `html.dark [data-header-tone="on-dark"] .lax-logo` still follow it, so the colour over a hero still wins in both themes.
  - The cascade layer is unchanged: `layer(base)` in Shop and Art, unlayered in Bid.
- Shop's `.lax-logo.shop-header__logo--*` rules (in `header.css`) only set sizing, not colour.

### 4. Chromium: computed colours and pixel diff
`review-tests/markup.mjs` renders the real `LaxLogo` and `LaxLockup` markup from the built package for each app's call sites:
- Art: header, phone mark, footer
- Shop: compact and full header, footer
- Bid: the exchange logo and Bid's real header lockup in its `text-on-surface` wrapper
- Account: its lockup

`review-tests/shoot.cjs` loads that markup with each app's compiled main and head CSS, in light and dark, at 375 px and 1280 px, with a plain header, a `data-header-tone="on-dark"` header and a footer. It resolves the computed colours and pixel-diffs main against head.

| App | Light logo | Dark logo | Over hero (light / dark) | Pixel diff (light/dark × 375/1280) |
|---|---|---|---|---|
| lax.art | rgb(0,0,0) | rgb(242,241,223) | rgb(255,255,255) / rgb(250,250,250) | 0 / 0 / 0 / 0 |
| Shop | rgb(0,0,0) | rgb(242,241,223) | rgb(255,255,255) / rgb(250,250,250) | 0 / 0 / 0 / 0 |
| Bid | rgb(0,0,0) | rgb(242,241,223) | rgb(255,255,255) / rgb(250,250,250) | 0 / 0 / 0 / 0 |
| Account | inherits text (rgb(28,23,13)) | inherits (rgb(242,241,223)) | (no header CSS) | 0 / 0 / 0 / 0 |

- All 16 pairs: **0 pixels different**, and every resolved token and colour is identical between main and head. Raw data is in `review-tests/results.json`.
- Screenshots are in `screenshots/<app>-<light|dark>-<375|1280>-<main|head>.png`. For example:
  - `screenshots/art-dark-375-head.png` and `screenshots/art-dark-375-main.png`
  - `screenshots/shop-dark-1280-head.png`
  - `screenshots/web-dark-375-head.png`
  - `screenshots/account-dark-1280-head.png`

## Findings (none blocking)

1. **The PR description overstates its reach for Bid.** It says `.lax-logo` is "the inline-SVG wordmark in the Bid, Shop and lax.art headers and footers". Bid never renders `.lax-logo`:
   - Bid's header uses `BidHeaderLockup` (`apps/web/src/components/layout/bid-header-lockup.tsx`), whose colour is `text-on-surface`.
   - Its footer, auth and onboarding logos use `apps/web/src/components/layout/lax-logo.tsx` (`<img>` assets).

   So this PR does **not** protect Bid's header lockup from the coming ink alias. In the specimen it resolves to rgb(26,28,28) in light, which is `--color-on-surface`, not obsidian. In dark it is cream only because on-surface is cream today. When 3.2 PR 2 aliases Bid's `--color-on-surface` to `--lax-fg`, Bid's lockup will move unless that PR pins it.

   This is outside the lax.art rule and does not block this PR. The Bid alias PR should pin `BidHeaderLockup` the same way, or its description should say the Bid lockup is meant to follow the ink. Account's lockup also inherits text colour; the PR already says #1626 pins it.
2. **Test quality is adequate but narrow.** `lax-logo-colour.test.ts` is a text contract on one CSS file. It follows the existing pattern (`readFileSync(process.cwd()/src/...)`, as `marketing-status-state.test.tsx` does). Mutation run (`review-tests/mutate.sh`):
   - Caught: reverting the dark rule to `--color-on-surface`, and adding a second `--color-on-surface` declaration.
   - Not caught:
     - (a) deleting the over-a-hero `.lax-logo` rules
     - (b) a later `.dark .lax-logo { color: var(--lax-fg) }`
     - (c) a more specific `html.dark .site-header .lax-logo { color: currentColor }`
     - (d) an app that loads `marketing-header.css` without `brand-primitives.css`

   Suggested, non-blocking:
   - Pin the hero rule too.
   - Change the negative assertion to "every `.lax-logo` rule's `color` is one of `--color-brand-900`, `--brand-light-cream` or `--color-hero-foreground`".
   - Ideally add a check that each app entry importing `marketing-header.css` also imports `brand-primitives.css`.

   The PR body mentions "a computed-style check in Chromium", but no such test is committed. It was evidently a manual check.
3. **Nit:** the comment's "so a change to the text colour never recolours the logo" holds only for consumers of `.lax-logo` (Shop and Art). See finding 1.

## Gates run locally (head merged onto main)
- `packages/marketing-ui`:
  - `vitest run --maxWorkers=2`: 112 files, 708 tests, all pass. Workspace deps were built first, otherwise 82 suites fail to resolve `@auction/branding` dist; that is an environment issue, not the PR.
  - `tsc --noEmit`: OK.
  - `build` (via turbo): OK.
  - `biome check` on both changed files: clean.
- App tests:
  - Art and Shop theme tests (`src/lib/theme`): pass.
  - Bid `site-header`, `lax-logo`, `auth-layout` and `view-transition-runtime` tests: 36 tests pass.
- Guardrails: `lint:ui-guardrails`, `lint:brand-name`, `lint:compositor`, `lint:test-mocks`, `lint:client-copy`, `lint:datetime`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:staff-legacy-shell`, `lint:layers` and `lint:deps` all pass.
- Builds: `next build` of apps/art and apps/shop pass (Shop has pre-existing warnings on `global-error.tsx`).
  - Not run: the full `next build` of apps/web and apps/account. Their compiled CSS was checked directly instead. Account's output is byte-identical; web's differs by the one line above.
- CI on `83fff8efc`: 38 check runs, all success except one skipped by design (`shop-v1-phase-smoke`). That includes `static-checks`, `build`, `test`, web vitest 1–8, `browser-gates`, `art-browser-gates`, `account-browser-gates` and `ui-chromium`. `mergeable_state` is `blocked`, which only waits for review.

## Couldn't run
- A real-page render of the built lax.art server. `next start` returns 500 without production env (`LAX_ART_PUBLIC_URL` and API origins), so I left it out. The compiled-CSS specimen above uses the real CSS and the real lockup markup instead.
- No Postgres-gated tests apply (CSS-only change).
