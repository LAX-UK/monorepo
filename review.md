Verdict: SHIP

# Review: PR #1649, lax.art crash page is the shared GlobalErrorPage (IDS-32, CSW-40)

Reviewed head `8ce1637a` (base: `main` at `8b8c310a`, PR is up to date with main). Independent review; the PR branch was not changed.

## Scope against the plan

Plan `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, section 4.1, PR 3: "Bid, Shop and lax.art: adopt `GlobalErrorPage`, which fixes the landmark (IDS-32, CSW-40, CSW-41)". This PR is the lax.art part. Adopting it one app at a time is a reasonable split, and the commit message says so.

| Row | Expected | Found |
| --- | --- | --- |
| IDS-32 † / CSW-40 † (lax.art part) | The crash page renders styled without the root CSS, on the shared page | `apps/art/src/app/global-error.tsx` now delegates to `GlobalErrorPage product="art"`. The old page used the kit `Button`, whose Tailwind classes need the root CSS that never loads on this route, in `system-ui`. That's gone. |
| 4.1 fix shape | LAX mark inline SVG, plain `<main>` with an inner live region, "Try again", "Go to the lax.art home page", `lang="en-GB"` | All present in the live page. |
| CSW-41 | Listed under PR 3 | Bid/Shop parts remain for their own PRs. lax.art already had a plain `<main>`, and it still has one. |

The diff stays in scope: the wrapper (+11/−18), its test, the `axe-core` dev dependency, and one lockfile entry.

## Owner rules

- **lax.art logo unchanged:** no logo asset or header lockup is touched. The crash page shows the plain LAX mark, as the plan specifies ("The LAX mark as inline SVG"). The old crash page had no logo at all.
- **Montserrat/Outfit only, and global-error loads the fonts itself:** the module now imports `./fonts`. In the production build, `/global-error` gets its own CSS chunk with only the two `@font-face` rules, and `next-font-manifest.json` lists both woff2 files for `src/app/global-error`. Live, `document.fonts` reports `montserrat` and `outfit` as loaded, the h1 uses Montserrat and the body uses Outfit. Before this PR, the page used `system-ui`, which broke this rule. This PR fixes that.
- **One identity / one accent:** neutral ink palette shared by every product. No navy (Bid) or teal (Account) leaks in.
- **Visible change:** intended and in the plan's "visible-change risk: medium" note. The page is now styled, the copy changes from "We could not load lax.art. Try again or return home." to "We couldn’t load lax.art. Try again in a moment.", and "Return home" becomes "Go to the lax.art home page". Nothing else on lax.art changes.

## Checked live (production build, real Next server)

`next build` on the PR, plus a throw-away local patch that made the root layout throw when an `x-crash` header is set (reverted, never committed). Then `next start` with the cross-product origins set, requesting a path with the header. The response is a 500, and the client renders the shared page.

| Capture | Result |
| --- | --- |
| Light, 1280px | White page, ink `rgb(24,26,26)`, black "Try again", outlined home link, both 44px tall. |
| Dark, 1280px | Page `rgb(18,20,20)`, text `rgb(237,237,235)`, inverted primary. |
| Light and dark, 375px (mobile, touch) | `scrollWidth` 375, so no horizontal scroll. The actions wrap cleanly. |
| Keyboard | The first Tab focuses "Try again" with a visible 2px outline. |
| Title | "Something went wrong · lax.art" |

## Accessibility

- axe-core 4.11.4 in Chromium on the live page (wcag2a/aa, 21a/aa, 22aa and best-practice, **contrast on**): 0 violations in light and dark, at 1280px and 375px.
- One plain `<main id="main-content">`, `role="alert"` on an inner wrapper, `lang="en-GB"`, decorative mark hidden from assistive technology.

## Code quality

The wrapper is now identical in shape to Account's (#1647): it reports to Sentry once, imports the fonts, and delegates. The page markup isn't duplicated any more, and the import of the root-CSS-dependent `Button` is gone. That's a real simplification.

## Tests

- New `global-error.test.tsx` (3 tests) loads the static markup as a whole document. It checks `lang`, the font classes, `data-lax-global-error`, the heading and sentence, the plain main, the retry button, the home link, and axe (contrast off in jsdom; covered live above).
- art full suite: **114 files, 872 tests passed** (`vitest run --maxWorkers=2`).
- `tsc -p apps/art --noEmit`: clean. `next build` (art): success. The one compile warning ("Critical dependency" from `@prisma/instrumentation` via `@sentry/nextjs`) predates this PR, because main's `global-error.tsx` already imported Sentry.

## Guardrails run

All exited 0: `biome check .` (3 pre-existing, unrelated warnings in staff-ui), `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:compositor`, `lint:test-mocks`, `lint:datetime`, `ci:shop-architecture` (includes `verify-art-theme`).

The lockfile merges cleanly with #1647.

## Non-blocking notes

1. **Sentry not asserted:** the test mocks `@sentry/nextjs` but never checks that `captureException` is called once. #1647's Account test does. A one-line assertion would keep the two wrappers covered equally. It's worth adding in a follow-up and doesn't block.
2. **Theme preference:** lax.art's own theme toggle (`MarketingThemeScript`) doesn't reach this page, so it follows the device setting. That's expected for a root-layout failure and is part of the shared design.
