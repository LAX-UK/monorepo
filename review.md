Verdict: FIX FIRST

# Review: #1635 fix(shop): ink, muted text and status colours alias the LAX system (TCM-4, TCM-5)

Reviewed head `a40a84fe` against its base, `fix/marketing-ui-logo-brand-cream` (#1627, `85a1ea93`). Plan: phase-4 fix plan §3.2, PR 2 (LAX Shop). Audit rows: TCM-4, TCM-5.

## Blocker: the lax.art logo on Shop's product door changes colour in light mode

The PR says "the lax.art/Bid product-door lockups have 0 changed pixels". That holds only in dark mode.

- In light mode, `MarketingProductDoor` paints its lockup with `currentColor`, which it inherits from the card text (`--color-on-surface`).
- #1627 pins `.lax-logo-ink` only under `html.dark` (`packages/marketing-ui/src/marketing-header.css:193`).
- With this PR, the ink parts of the lax.art and LAX Bid door lockups on the Shop home page change from #1c170d to #181a1a.

I measured it on `next build` + `next start` of base and head, at 1280px in light, with Playwright element screenshots of `.lax-logo-ink svg`:

| Lockup | Fill, base → head | Pixels changed |
|---|---|---|
| lax.art door | rgb(28,23,13) → rgb(24,26,26) | 17.3% |
| LAX Bid door | rgb(28,23,13) → rgb(24,26,26) | 20.2% |
| Both, in dark | rgb(242,241,223), unchanged | 0% |

This breaks the owner rule "never change the lax.art logo", and the PR's evidence claim is incorrect.

**Fix:** pin `.lax-logo-ink` in light mode too, to a brand primitive and not the text ink. Best done in #1627 next to the dark rule; the same fix clears #1634.
- Pinning the current #1c170d keeps the design exactly.
- Moving to obsidian, like the header `.lax-logo`, is itself a visible change and needs the owner's sign-off.

Then re-shoot the light doors and correct the description.

## Verified

- **Diff against the base:** only `apps/shop/src/app/base.css` and `scripts/ci/verify-shop-theme.test.mjs` change. The token table matches the code. Aubergine accent, CTA, links, ring, surfaces and fonts are untouched.
- **Header and footer logos:** `.lax-logo` and `svg.lax-lockup` in the header and footer have identical computed colours before and after: light rgb(0,0,0), dark rgb(242,241,223).
- **Pages, before and after** (my own run: `/`, `/artworks` and `/basket`, light and dark, 375px and 1280px):
  - Page heights are identical.
  - 1.0% to 3.6% of pixels change.
  - The histograms contain only the intended swaps:
    - #1c170d → #181a1a
    - #474747 → #5b5e5e
    - #f2f1df → #ededeb
    - #c9c5bc → #a4a7a7
  - Plus their anti-aliasing. Apart from the door lockups above, nothing else changed.
  - These runs need `LAX_SHOP_STOREFRONT_URL` set. Without it every page renders the error page.
- **Contrast (AA), recomputed:** muted on #fff is 6.55, muted on #eee is 5.64, dark muted on #333534 is 5.10, dark error on #93000a is 4.77, and light success on #eee is 5.67. All pass.
- **Brand rules:** Shop keeps its one accent, aubergine. No font change.

## Commands run (at the PR head)

| Check | Result |
|---|---|
| `node --test scripts/ci/verify-shop-theme.test.mjs` | 5 pass |
| `apps/shop`: `vitest run --maxWorkers=2` | 805 tests pass |
| `apps/shop`: `tsc --noEmit` | clean |
| `apps/shop`: `next build` | pass |

## Nits

- In dark, links and the ring stay #f2f1df against #ededeb text. That is TCM-31 (§3.2 PR 7), so defer it.
- Add a guard that door lockups never take the text ink in either scheme: extend `packages/marketing-ui/src/lax-logo-colour.test.ts` from #1627.

## Fixes after review

Head after fixes: `3b62d256` on `fix/shop-lax-palette-aliases`. Two normal commits on top of `a40a84fe`, no force push:
- `bb4cd9be`: merges `origin/main` (#1627 has merged). It merged cleanly, and the #1627 files are main's version, unchanged by the merge.
- `3b62d256`: the fix. It's the same change as #1634's `f9820060`, so the two merge cleanly in either order.

1. **Blocker, the lax.art and Bid door lockups in light: fixed.** `packages/marketing-ui/src/marketing-header.css` now pins `.lax-logo-ink { color: #1c170d }` in light. That's the doors' established ink, so nothing changes visibly. Dark keeps #1627's light cream. The lockups no longer inherit `currentColor` from the card text, so `--color-on-surface` → `var(--lax-fg)` can't recolour the lax.art logo.
   - Obsidian/`--color-brand-900` was not used because it would be a visible change and needs the owner's sign-off.
   - Only Shop and lax.art render product doors. Both paint them #1c170d in light on `main` today, so this rule changes nothing on `main` either.
2. **Nit, guard the door lockups: done.** `packages/marketing-ui/src/lax-logo-colour.test.ts` now requires the light `.lax-logo-ink` rule and fails if it reads `--color-on-surface` or `currentColor`. Dark was already covered.
3. **Nit, dark links and ring:** left for TCM-31 (§3.2 PR 7).
4. **The PR body's evidence line** ("the lax.art/Bid product-door lockups have 0 changed pixels") now holds in both schemes. See below.

### Measured after the fix

`next build` + `next start` of Shop at the new head (with `LAX_SHOP_STOREFRONT_URL` and the other origins set to local values), with Playwright on Chromium, home page, reduced motion:

| Scheme | Width | `.lax-logo-ink` (lax.art and Bid doors) | Body text | `.lax-logo` (header, footer) |
|---|---|---|---|---|
| light | 375 | rgb(28, 23, 13) | rgb(24, 26, 26) | rgb(0, 0, 0) |
| light | 1280 | rgb(28, 23, 13) | rgb(24, 26, 26) | rgb(0, 0, 0) |
| dark | 375 | rgb(242, 241, 223) | rgb(237, 237, 235) | rgb(242, 241, 223) |
| dark | 1280 | rgb(242, 241, 223) | rgb(237, 237, 235) | rgb(242, 241, 223) |

- The door lockups match the base in both schemes: rgb(28, 23, 13) in light, and the light cream in dark.
- The header and footer logos match the review's base values.
- Screenshots: `review-shots/fix-light-375.png`, `fix-dark-375.png` (full page), `fix-light-1280.png` and `fix-dark-1280.png`.

### Gates after the fixes

| Check | Result |
|---|---|
| `node --test scripts/ci/verify-shop-theme.test.mjs` | 5 pass |
| `packages/marketing-ui`: `lax-logo-colour.test.ts` | 3 pass (the full suite, 724 tests, passed on #1634 with the identical change) |
| `apps/shop`: `vitest run --maxWorkers=2` | 129 files, 803 tests pass |
| `apps/shop`: `tsc --noEmit` | clean |
| `turbo build --filter=@auction/shop...` (`next build` included) | pass |
| `lint:ui-guardrails`, `lint:brand-name`, `lint:deps`, `lint:compositor` | pass |

Aubergine accent, CTA, links, ring, fonts, layout, Lenis and the logos are unchanged.

## Final recheck
Verdict: SHIP

Rechecked on 23 Nov 2026 at head `3b62d256` (`fix/shop-lax-palette-aliases`), merged locally with current `main` (`dde38e4e`). Nothing on the PR branch was changed.

- **Blocker (the lax.art and Bid door lockups recoloured in light): fixed, with evidence.** The light pin is `.lax-logo-ink { color: #1c170d }` in `packages/marketing-ui/src/marketing-header.css`, the same hunk as #1634's `f9820060`. `.lax-logo-ink` is used only by `MarketingProductDoor` (lax.art and Shop).
- **My own measurement:** `turbo build --filter=@auction/shop...` (17 of 17) and `next start` of the PR merged with `main`, with `LAX_SHOP_STOREFRONT_URL` and the other origins set locally. Then Playwright on Chromium, home page, reduced motion:

  | Scheme | Width | lax.art and Bid door lockups | Body text | Header and footer `.lax-logo` |
  |---|---|---|---|---|
  | light | 375 / 1280 | rgb(28, 23, 13), the base value | rgb(24, 26, 26) | rgb(0, 0, 0) |
  | dark | 375 / 1280 | rgb(242, 241, 223), the base value | rgb(237, 237, 235) | rgb(242, 241, 223) |

  - Page heights: 4,250px at 375 and 4,039px at 1280, the same in both schemes.
  - My four screenshots are **byte-identical** to the committed `review-shots/fix-*.png`.
  - The lax.art logo on Shop's door doesn't change, which is the owner rule.
- **Nit (guard the door lockups): done.** `lax-logo-colour.test.ts` passes 3 of 3 on the merged tree.
- **Contrast (AA):** no token value changed after the review. Every pair is still at least 4.5; the lowest is 4.73. The door ink is unchanged.
- **Lenis untouched.** The diff against `main` is four files: `apps/shop/src/app/base.css`, `scripts/ci/verify-shop-theme.test.mjs`, `marketing-header.css` and `lax-logo-colour.test.ts`. No motion file. Aubergine accent, CTA, links, ring and fonts are unchanged.
- **Gates on the merged tree:** `node --test scripts/ci/verify-shop-theme.test.mjs` 5 pass; `lax-logo-colour.test.ts` 3 pass; shop build passes.
- **CI:** all 41 checks on `3b62d256` succeeded. That includes `ci-result`, `build`, `static-checks`, the 8 web vitest shards, the 4 `shop-v1-phase-smoke` parts and all three browser-gate jobs.
- **Mergeable:** `git merge-tree` with `dde38e4e` is clean. Merging after #1634 is also clean, because the identical hunk merges cleanly. GitHub showed `unknown` while it recomputed.

Non-blocking:
- The PR body is out of date. It still says it's stacked on #1627, and that #1627 keeps the door lockups on the brand colours. The light pin now lives in this PR. Consider correcting the description.
- TCM-31 stays deferred.
