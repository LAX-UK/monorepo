Verdict: SHIP

# Review of PR #1683: side sheet titles have one style (CSW-71)

Head reviewed: `e19a7b434` (`fix/marketing-sheet-title-one-style`), based on current `origin/main` (`1df7caeb0`, 0 commits behind).

## Plan and audit match

- Plan: phase 4, group 8, PR 5, first half ("marketing-ui: sheet titles in sentence case, and the doc fixed (CSW-71)"). CSW-73 (lax dialog handle) is correctly left out.
- Audit row CSW-71: the 12px label style and the `titleCase` option are gone, and `MarketingSideSheet` has one 24/32 sentence-case title on the bottom sheet and the side sheet. The doc line ("the default keeps the caps style") is fixed in `docs/DESIGN_SYSTEM.md` and `docs/ui/art-figma-inventory.md`.
- The row also lists Shop, Bid and Account sheet titles. They aren't on the primitive yet, so the row stays partly open until CSW-72 / CSW-68 move them across. The PR body says this plainly. That's fine for this plan PR, but the row shouldn't be marked closed yet.

## Owner rules

- One LAX identity, accents, fonts: no colour or font change. The title keeps `text-on-surface` and the Montserrat/Outfit stack. No navy is used.
- lax.art logo: untouched.
- Established design: the 24/32 heading is the style the two enquiry sheets already use, so lax.art now has one title size for sheets.
- Visible change: one, and it's intended. The phone "More options" sheet title on the lax.art artwork page goes from 12px to 24px. The enquiry sheets look the same as before.
- No dates, money or copy are touched.

## Code (SOLID / clean)

- An unused variation is removed rather than a new one added. The props get narrower, and the only two callers that passed `titleCase` are updated. `git grep titleCase` finds no other TSX users.
- `TITLE_CLASS` is one constant shared by both overlay branches, so there's no drift.
- Nit (not blocking): the component test runs the phone branch only (`useIsLg` is false in jsdom). Both branches use the same constant, so the risk is low.

## Accessibility

- The title is still the dialog's accessible name (Radix `Title`), and the test finds it by role and name.
- The bigger heading improves hierarchy. There's no change to focus return, the close button or the description.

## Screenshots (my own render)

I rendered the real `MarketingSideSheet` from `origin/main` and from this PR, with lax.art's built CSS and fonts, in Chromium at 375px and 1280px, light and dark. I didn't commit them.
- 375 light, before: a 12px "More options" label. After: the 24px heading, the same as "Send an enquiry".
- 375 dark and 1280 light/dark, after: the heading, divider, close button and body read correctly. The tokens flip in dark mode.
- There's no horizontal scroll at 375 (`scrollWidth` 375) or 1280.

## Gates I ran on the PR head

- `packages/marketing-ui`: `vitest run --maxWorkers=2`: 774/774 pass. `tsc --noEmit`: pass.
- `apps/art`: `tsc --noEmit`: pass. `vitest run --maxWorkers=2 src/components/enquiry src/components/artwork`: 7/7 pass.
- `turbo run build` for `@auction/art...`, `@auction/shop...`, `@auction/ui...` and `@auction/email...` (26 tasks, including the lax.art `next build`): pass.
- `biome check` on the touched paths: clean.
- `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:deps`, `lint:client-boundary`, `lint:test-mocks`, `lint:datetime`, `lint:web-guardrails`, `lint:layers`, `lint:compositor` and `lint:legal-names`: all pass.

## Conflicts with other open PRs

- File overlap: only #1658 (`feat/ui-button-default-primary`) touches `art-general-enquiry-sheet.client.tsx`. `git merge-tree` of #1683 with #1658 is clean, and each merges cleanly into `origin/main`.
- #1662 (the 44px dialog close, CSW-70) and #1665 (Close labels, CSW-74) don't touch `marketing-side-sheet.tsx`.

## Before merge

Nothing is blocking. When this lands, leave CSW-71 open for Shop, Bid and Account until they adopt `MarketingSideSheet`.
