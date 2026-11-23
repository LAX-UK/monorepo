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
