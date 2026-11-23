Verdict: SHIP

# Review of PR #1626: fix(account): ink, muted text and status colours alias the LAX system (TCM-4, TCM-5)

- Head: `fix/account-lax-palette-aliases` @ `52e52e3af` (2 commits)
- Base: `fix/ui-read-css-color` @ `5710aa49a` (PR #1624). The diff was reviewed against that base: 6 files, +79/-33.
- All numbers below come from my own runs. I did not copy them from the PR description.

## Summary

The PR does what it says. On `:root`, only the intended tokens change, in both themes. Every pixel difference on a specimen page comes from those tokens: a control run that applied just those token values to the base CSS matched the head CSS with **0 differing pixels**. Every text pair Account uses is still AA at rest in both themes. The LAX lockup stays cream `#f2f1df` in dark, and every `LaxLockup` in Account takes `text-logo-ink`. `light-dark()` resolves correctly in every theme path Account has (OS setting, stored choice, header toggle), because Account puts `color-scheme` on `<html>` together with the `.dark` class. Stripe gets resolved hex in both themes.

I found no blocking issues. There are a few follow-ups below. CI has not run on this PR because its base is not `main` (see "CI").

## What I ran

| Check | Result |
|---|---|
| `apps/account` vitest `--maxWorkers=2` | 122 files, 1081 tests, all pass |
| `apps/account` `tsc --noEmit` | pass |
| `turbo build --filter=@auction/account...` (includes `next build`, cache miss) | pass |
| `node --test scripts/ci/verify-account-theme.test.mjs` | 10/10 pass (2 new) |
| `biome check` on the 6 changed files | clean |
| `lint:ui-guardrails`, `lint:brand-name`, `lint:datetime`, `lint:client-copy`, `lint:compositor`, `lint:test-mocks`, `lint:layers`, `lint:deps`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:staff-legacy-shell`, `lint:legal-names` | all pass |
| Tailwind 4.2.2 compile of Account `globals.css` (base and head, `optimize: true`) and full `:root` resolution in Chromium, light and dark | see below |
| Real Account pages from `next start` (head build), with the base stylesheet swapped in for "before" | see below |

The scripts are in `review-tests/pr1626/`. Each one carries a `.txt` suffix so the repo's pre-commit Biome check skips it; drop the suffix to run it.
- `compile.cjs`, `resolve.cjs`: compile and resolve every custom property.
- `contrast.cjs`, `contrast2.cjs`: WCAG contrast, token matrix and component states.
- `shots.cjs`, `control.cjs`: specimen screenshots and the 0-pixel control.
- `real.cjs`, `toggle.cjs`: real pages and the theme paths.
- `rcc.cjs`: Stripe `readCssColor`.
- `review-specimen.tsx`: the specimen, rendered from real `@auction/ui` and Account components.

## 1. Token diff (Chromium, all 337 custom properties on `:root`)

Light has 8 differences: the 7 changed tokens plus the new `--color-logo-ink`.

| Token | Base | Head |
|---|---|---|
| `--color-on-surface` | `#1c170d` | `#181a1a` |
| `--color-on-surface-variant` | `#474747` | `#5b5e5e` |
| `--color-on-secondary-container` | `#1c170d` | `#181a1a` |
| `--color-popover-foreground` (alias of on-surface) | `#1c170d` | `#181a1a` |
| `--color-product-art` (alias of on-surface) | `#1c170d` | `#181a1a` |
| `--color-success` | `#1f7a35` | `#1b6b2f` |
| `--color-error` | `#ba1a1a` | `#b42318` |
| `--color-logo-ink` (new) | – | `#181a1a` |

Dark has 7 differences. `on-secondary-container` keeps its own dark value, `#e8e7e7`.

| Token | Base | Head |
|---|---|---|
| `--color-on-surface` | `#f2f1df` | `#ededeb` |
| `--color-on-surface-variant` | `#c9c5bc` | `#a4a7a7` |
| `--color-popover-foreground` | `#f2f1df` | `#ededeb` |
| `--color-product-art` | `#f2f1df` | `#ededeb` |
| `--color-success` | `#56d364` | `#86d59a` |
| `--color-error` | `#ffb4ab` | `#f6a49c` (`--lax-danger-fg`) |
| `--color-logo-ink` (new) | – | `#f2f1df` (unchanged lockup colour) |

No other token changed: no surface, container, accent, CTA, link, ring, outline, radius, shadow or font.

I also compared the stylesheet that `next build` actually serves with my compiled head CSS. All colour tokens are identical. The only differences are whitespace in minification, plus `--tw-gradient-from-position` (`0px` from Next's minifier vs `0%`), and that difference exists on the base too.

**The pixel differences are fully explained by these tokens.** Specimen screenshots at 375 and 1280, light and dark, show 21–27k differing pixels between base and head. When I set just the changed tokens above on the base CSS, the result matched head with **0 differing pixels** in all 4 shots (`control.cjs`).

Compiled-CSS note (no effect in practice): Tailwind's fallback rules for opacity modifiers and `color-mix()`, outside the `@supports (color: color-mix(...))` branch, are no longer precomputed hex. Examples are `text-on-surface-variant/70` and `hover:bg-[color-mix(... --color-error ...)]`. With a `var()` token they fall back to the full-strength token. Only browsers without `color-mix()` use those rules, and those browsers also lack `light-dark()`. Chromium takes the `@supports` branch, as the 0-pixel control confirms.

## 2. Contrast (WCAG 2.x, computed in Chromium on the compiled CSS)

I checked 141 pairs per theme: every changed text token against every Account background token (page, footer, surface, popover, the four surface containers, the secondary and primary containers, the error, success and danger containers). The full output is in `contrast.cjs`. In both themes, every changed text token clears 4.5:1 on every neutral surface and on the success, danger, info and warning containers. Lowest values:

- Light: success on error-container, 5.09.
- Dark: muted on surface-container-high, 4.73.

Pairs that matter for Account's actual components:

| Theme | Pair | Base | Head |
|---|---|---|---|
| light | body on surface | 17.83 | 17.48 |
| light | muted on surface-container-high (neutral badge) | 7.58 | 5.34 |
| light | success on surface-container-high | **4.40** | 5.37 (fixes an existing AA fail) |
| light | success on success/15 (wizard "done") | **4.38** | 5.23 (fixes an existing AA fail) |
| light | error on surface (destructive alert) | 6.46 | 6.57 |
| light | error on error-container | 5.00 | 5.09 |
| light | on-error on error (destructive button) | 6.46 | 6.57 |
| light | on-error on error, hover | 5.17 | 5.12 |
| dark | body on surface | 15.02 | 14.60 |
| dark | muted on surface-container-high (neutral badge) | 6.66 | 4.73 |
| dark | muted on footer-bg | 11.17 | 7.93 |
| dark | error on surface | 10.08 | 8.73 |
| dark | **error on error-container** | 5.51 | **4.77** (passes) |
| dark | **on-error label on error (destructive button)** | 7.72 | **6.68** (passes) |
| dark | on-error on error, hover | 5.89 | 5.14 |
| dark | success on surface-container-high | 5.95 | 6.55 |
| non-text | works-by-product bar (on-surface-variant vs surface) | 9.29 / 9.94 | 6.55 / 7.06 |

The dark error tone is a good choice. Using `--lax-danger` (`#ef6a5e`) would have failed under the `#690005` label. `--lax-danger-fg` passes as text, on the dark error container, and under the label.

## 3. LAX lockup and the lax.art logo

- In the specimen and on the real pages (sign-in split, and the 404 page with header and footer `AccountFrame`), the computed lockup fill is `rgb(242, 241, 223)` = `#f2f1df` in dark, before and after. In light it moves from `#1c170d` to `#181a1a`, together with the body text, as the PR intends.
- In `apps/account/src`, `LaxLockup` appears 3 times (2 in `account-frame.tsx`, 1 in `sign-in-split.tsx`). All 3 take `text-logo-ink`. The new contract test enforces this.
- The lax.art logo does not change. Account shows other products' lockups (including lax.art's) as static SVG `<img>` assets (`product-lockups.ts`), so tokens cannot reach them. The PR touches nothing in `apps/art` or `packages/branding`. In Account, only the `ProductName` text for lax.art (`--color-product-art`) follows the ink. That is a text name, not the logo.

## 4. `light-dark()` and Account's theme mechanism

- Account sets the theme with the `.dark` class on `<html>`. In `@layer base`, `globals.css` maps `html { color-scheme: light }` and `html.dark { color-scheme: dark }`, so the scheme always follows the class. `lax-system.css` does not set `color-scheme` on `:root`, so there is no specificity fight with the `html` rule.
- I checked this on the real build (`toggle.cjs`). In each case, `color-scheme`, every changed token and the lockup resolved to the correct side, and clicking the header toggle flipped them all:

  | OS setting | Stored choice | Result |
  |---|---|---|
  | dark | light | light |
  | light | dark | dark |
  | dark | none | dark |
  | light | none | light |

- No part of Account forces a theme through a class or `data-theme` on a subtree. `rg` finds no `data-lax-scheme`, no `.dark` or `.light` island, and no inline `color-scheme` in `apps/account/src`. Account's only `MediaPlaceholder` is `tone="auto"`. Lightning CSS keeps `light-dark()` native (no `--lightningcss-light/dark` polyfill), so the pairs resolve where they are used, against the element's inherited `color-scheme`.

## 5. Stripe payout card (`readCssColor`, #1624)

Results with the head CSS in Chromium. These are byte-identical to the base values for unchanged tokens:

| | `colorText` | `colorDanger` | `colorPrimary` | `colorBackground` |
|---|---|---|---|---|
| light | `#181a1a` | `#b42318` | `#0f766e` | `#ffffff` |
| dark | `#ededeb` | `#f6a49c` | `#2dd4bf` | `#1a1c1c` |

The raw `getPropertyValue` is `light-dark(...)`, which is why #1624 is needed. The new fallbacks (`#181a1a`, `#b42318`) match the new light values. Fallbacks have always been light-only, so that behaviour is unchanged.

## 6. Screenshots (`screenshots/pr1626/`, 1x DPR)

Each set is base vs head, light and dark, at 375px and 1280px. No shot has horizontal scroll (`scrollWidth` equals the viewport).

- Specimen built from real components (lockup, text, link, error/success text, card, input, all five `SellingStatus` tones, primary/destructive/secondary/outline buttons, containers, destructive and success alerts, footer lockup): `specimen-{base,head}-{light,dark}-{375,1280}.png`
- Real sign-in split (`/?error=access_denied` from `next start`): `signin-error-{base,head}-{light,dark}-{375,1280}.png`
- Real 404 inside `AccountFrame` (header and footer lockups): `not-found-{base,head}-{light,dark}-{375,1280}.png`

The signed-in Account pages need a live OIDC issuer, so I did not render them. The specimen and the token proof cover their tokens.

## Findings

None of these block the merge.

1. **CI has not run on #1626.** Workflows trigger only on PRs targeting `main`, and this PR targets `fix/ui-read-css-color`. The base PR #1624 has all checks green, including `account-browser-gates`. My local runs above stand in for CI here. Merge only after #1624 lands, this PR is retargeted to `main`, and CI is green.
2. **The destructive button's pressed state falls below 4.5:1 in dark.** This applies to `packages/ui` `button.tsx`, `active:bg-[color-mix(error 72%, on-error)]`, which Account uses in `delete-account-form.client.tsx`. The pair moves from 4.57 to **4.05**. Light was already failing on the base (4.03 to 3.93). The state only shows while the button is held down, so I don't treat it as blocking. It is worth a follow-up in the shared button: mix toward a tone that keeps the label at 4.5:1 or more, or step the pressed fill the other way.
3. **Hosted sign-in no longer matches Account.** `packages/auth/src/hosted-auth/tokens.ts` and `styles.ts` still use `#474747`, `#c9c5bc`, `#ffb4ab` and `#56d364`. `sign-in-split.tsx` says the issuer's HTML frame should stay in step with Account's. Until the hosted-auth alias PR lands (the plan gives it its own PR), Account's signed-out pages and the issuer's pages differ slightly in muted, error and success colours. Make sure that PR follows soon.
4. **Latent trap: muted text on the dark error container is 3.86:1.** Account does not use that pair today; the danger badge uses `on-error-container`, at 13+:1. If someone later puts `text-on-surface-variant` inside `bg-error-container`, it will fail. A one-line comment next to `--color-error-container` would prevent that.
5. **Dark links and the focus ring stay cream, next to `#ededeb` body text (1.03:1 between them).** Links stay underlined, so colour is not the only cue. The PR already says the link and ring rule belongs to TCM-31, and I agree.
6. **Browser floor.** Account's core text colours now need `light-dark()` (Chrome 123+, Safari 17.5+, Firefox 120+). On older engines, `color: var(--color-on-surface)` becomes invalid at computed-value time and falls back to the inherited `CanvasText`, which stays readable. Error and success text lose their colour there. Bid web already depends on `light-dark()` for status inks, so this is not a new floor for the family. It is just new for Account.
7. Nits:
   - The `className` order in the three lockups (`block text-logo-ink h-8 ...`) is not sorted. Biome does not flag it.
   - The contract test's `/<LaxLockup\b[^>]*>/` cannot see a lockup whose props contain `>`, such as an arrow function. That is fine for the current code.

## Tests in the PR

- `verify-account-theme.test.mjs`: the alias assertion fails on the base literals, so it guards against regression. The lockup test checks both the cream in dark and `text-logo-ink` on every `LaxLockup`. Both are good.
- `success-contrast.test.ts`: it now resolves `var(--lax-…)` aliases per scheme from `lax-system.css`. Dark falls back to the light rule when the dark block has no declaration, which is the correct cascade. It still covers success only. Error on error-container and on-error under error would be cheap to add, because the helper now supports them. That is optional.

## Conflict resolution

#1624 (the base) was squash-merged into `main` as 1b997fdf, which made this branch conflict. I merged `origin/main` (5e92f591) into `fix/account-lax-palette-aliases` as merge commit 5b835553. There was no rebase and no force push.

- `apps/account/src/components/selling/payout-account-card.client.tsx`: this was the only conflict. Main has #1624's `readCssColor` calls with the old fallbacks (`#1c170d`, `#ba1a1a`). This PR changes only those fallbacks, to `#181a1a` and `#b42318`. I kept main's `readCssColor` import and calls and put the PR's fallback values on top.
- #1624's other files are `packages/ui/src/lib/read-css-color*`, `apps/web/src/lib/connect/use-connect-appearance.ts` and `packages/shop-portal/.../payout-account-panel.client.tsx`. They merged cleanly, and they are byte-identical to `main`.
- `git diff origin/main` now shows only this PR's own 6 files: `globals.css`, `success-contrast.test.ts`, the payout card fallbacks, `account-frame.tsx`, `sign-in-split.tsx` and `verify-account-theme.test.mjs`.
- Checks after the merge:
  - `apps/account`: `vitest run --maxWorkers=2` (122 files, 1081 tests), `tsc --noEmit` and `next build` all pass.
  - `biome check` on the resolved file passes.
  - These guardrails pass: `lint:ui-guardrails`, `lint:compositor`, `lint:brand-name`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:client-copy` and `ci:shop-architecture` (the Account, Art and Shop theme contracts).
