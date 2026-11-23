Verdict: FIX FIRST

# Review: #1634 fix(art): ink, muted text and status colours alias the LAX system (TCM-4, TCM-5)

Reviewed head `bd84cee1` against its base, `fix/marketing-ui-logo-brand-cream` (#1627, `85a1ea93`). Plan: phase-4 fix plan §3.2, PR 2 (lax.art). Audit rows: TCM-4, TCM-5.

## Blocker: the logos on lax.art's product doors change colour in light mode

The PR says "the product-door lockups have 0 changed pixels". That holds only in dark mode.

- In light mode, `MarketingProductDoor` paints its lockup with `currentColor`, which it inherits from the card text (`--color-on-surface`).
- #1627 pins `.lax-logo-ink` only under `html.dark` (`packages/marketing-ui/src/marketing-header.css:193`). In light mode the door logos still follow the text ink.
- Once `--color-on-surface` aliases `--lax-fg`, the ink parts of the LAX Shop and LAX Bid door lockups on the lax.art home page change from #1c170d to #181a1a.

I measured it on `next build` + `next start` for both sides, at 1280px in light, with Playwright element screenshots of `.lax-logo-ink svg`:

| Lockup | Fill, base → head | Pixels changed |
|---|---|---|
| LAX Shop door | rgb(28,23,13) → rgb(24,26,26) | 14.0% |
| LAX Bid door | rgb(28,23,13) → rgb(24,26,26) | 20.1% |
| Both, in dark | rgb(242,241,223), unchanged | 0% |

The owner rule is that logo colours never follow a text-colour change, and that alias PRs prove no unintended visible change. The same defect is on Shop's doors in #1635, where the logo that changes is lax.art's own.

**Fix:** pin `.lax-logo-ink` in light mode too, to a brand primitive and not the text ink. The cleanest place is #1627, next to the dark rule. Then the door lockups behave like `.lax-logo`.
- Pinning the current value (#1c170d) keeps the established design exactly.
- Pinning `--color-brand-900`/obsidian, like the header `.lax-logo`, would itself be a visible change, so it needs the owner's sign-off.

After the fix, re-run the light door shots and correct the PR's evidence text.

## Verified

- **Diff against the base:** only `apps/art/src/app/base.css`, `apps/art/src/app/footer.css` and `scripts/ci/verify-art-theme.test.mjs` change. The token table in the description matches the code.
- **`.art-lockup__tag` in `footer.css`:** in dark it moves from `--color-on-surface` (cream) to `--color-brand-light-cream`, the same value. This correctly decouples the tag from the text ink. Light mode was already obsidian, so it doesn't change.
- **The rest of the page, before and after** (my own run: `/` and `/artists`, light and dark, 375px and 1280px, `next start` of the base and the head):
  - Page heights are identical.
  - 1.2% to 3.0% of pixels change.
  - The histograms contain only the intended swaps and their anti-aliasing:
    - #1c170d → #181a1a
    - #474747 → #5b5e5e
    - #f2f1df → #ededeb
    - #c9c5bc → #a4a7a7
  - The header and footer `.lax-logo` and `.art-lockup__tag` computed colours are identical: light rgb(0,0,0), dark rgb(242,241,223).
- **Contrast (AA), recomputed:**

  | Pair | Ratio |
  |---|---|
  | muted #5b5e5e on #fff | 6.55 |
  | muted #5b5e5e on #eee | 5.64 |
  | dark muted #a4a7a7 on #333534 | 5.10 |
  | dark error #f6a49c on the error container #93000a | 4.77 |
  | error #b42318 on #ffdad6 | 5.09 |
  | success #1b6b2f on #eee | 5.67 |

  All pass. Light success on surface-container-high improves from 4.40 to 5.37.
- **`light-dark()` resolution:** `--lax-*` and the aliases are both declared on the root, where `html.dark` sets `color-scheme`, so they resolve correctly. The computed root values in the build confirm it.
- **Brand rules:** no font, accent or layout change. One accent per product holds.

## Commands run (at the PR head)

| Check | Result |
|---|---|
| `node --test scripts/ci/verify-art-theme.test.mjs` | 6 pass |
| `apps/art`: `vitest run --maxWorkers=2` | 869 tests pass |
| `apps/art`: `tsc --noEmit` | clean |
| `apps/art`: `next build` | pass |
| `lint:ui-guardrails`, `lint:brand-name`, `lint:deps` | pass |

## Nits

- In dark, links and the ring stay #f2f1df while text becomes #ededeb, as the PR notes. That belongs to TCM-31 (§3.2 PR 7). Fine to defer.
- The new theme-contract test pins the declarations, but it doesn't guard the logo-colour invariant. Add an assertion that `.lax-logo-ink` has a non-text-ink colour in both schemes, so this regression can't come back.

## Fixes after review

Head after fixes: `f9820060` on `fix/art-lax-palette-aliases`. Two normal commits on top of `bd84cee1`, no force push:
- `2604aa5f`: merges `origin/main` (#1627 has merged). It merged cleanly, and the #1627 files (`packages/marketing-ui/src/marketing-header.css`, `lax-logo-colour.test.ts`, `marketing-product-door.tsx`) are main's version, unchanged by the merge. The PR's diff against `main` is again only `apps/art/src/app/base.css`, `apps/art/src/app/footer.css` and `scripts/ci/verify-art-theme.test.mjs`, plus the fix below.
- `f9820060`: the fix.

1. **Blocker, the door lockups in light: fixed.** `.lax-logo-ink` now has a light-mode rule in `packages/marketing-ui/src/marketing-header.css`: `color: #1c170d`. That's the doors' established lockup ink, so nothing changes visibly. Dark keeps `html.dark .lax-logo-ink { color: var(--brand-light-cream) }` from #1627. The lockups no longer inherit `currentColor` from the card text, so the `--lax-fg` alias can't recolour them.
   - Why not obsidian or `--color-brand-900`: those would be a visible change, and that needs the owner's sign-off (the review's option 2). No brand primitive equals #1c170d, so the value is pinned in the rule and the comment says why.
   - Only lax.art and Shop render product doors. On `main` both currently paint them #1c170d in light, so this rule changes nothing on `main` either.
   - The same commit is on #1635, so whichever merges second merges it cleanly.
2. **Nit, guard the invariant: done.** `packages/marketing-ui/src/lax-logo-colour.test.ts` has a new test, "pins the product doors' lockups in light too, so they never take the text ink". It requires the `.lax-logo-ink` light rule and fails if that rule reads `--color-on-surface` or `currentColor`.
3. **Nit, dark links and ring vs text:** left for TCM-31 (§3.2 PR 7), as the review says.
4. **The PR body's evidence line** ("the product-door lockups have 0 changed pixels") is now true in both schemes. See the measurement below.

### Measured after the fix

`next build` + `next start` of lax.art at the new head, with Playwright on Chromium, home page, reduced motion:

| Scheme | Width | `.lax-logo-ink` (both doors) | Body text | Header/footer `.lax-logo` |
|---|---|---|---|---|
| light | 375 | rgb(28, 23, 13) | rgb(24, 26, 26) | rgb(0, 0, 0) |
| light | 1280 | rgb(28, 23, 13) | rgb(24, 26, 26) | rgb(0, 0, 0) |
| dark | 375 | rgb(242, 241, 223) | rgb(237, 237, 235) | rgb(242, 241, 223) |
| dark | 1280 | rgb(242, 241, 223) | rgb(237, 237, 235) | rgb(242, 241, 223) |

- The door lockups are the base's rgb(28, 23, 13) in light, and the light cream in dark. Body text takes the intended `--lax-fg` alias.
- The lax.art logo is unchanged. On the hero (the `on-dark` header tone) it stays white, as before.
- Screenshots: `review-shots/fix-light-375.png`, `fix-dark-375.png` (full page), `fix-light-1280.png` and `fix-dark-1280.png`.

### Gates after the fixes

| Check | Result |
|---|---|
| `packages/marketing-ui`: `vitest run --maxWorkers=2` | 114 files, 724 tests pass |
| `packages/marketing-ui`: `tsc --noEmit` | clean |
| `node --test scripts/ci/verify-art-theme.test.mjs` | 6 pass |
| `apps/art`: `vitest run --maxWorkers=2` | 113 files, 867 tests pass |
| `apps/art`: `tsc --noEmit` | clean |
| `turbo build --filter=@auction/art...` (`next build` included) | 18 of 18 tasks pass |
| `lint:ui-guardrails`, `lint:brand-name`, `lint:deps`, `lint:compositor` | pass |
| `biome check` (pre-commit) on the changed files | clean |

Lenis, fonts, layout and the lax.art logo are untouched.
