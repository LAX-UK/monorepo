Verdict: SHIP

# Review: PR #1647, LAX Account crash page on the shared GlobalErrorPage (IDS-31, CSW-39)

Reviewed head `4925b383` (base: `main` at `8b8c310a`, PR is up to date with main). Independent review; the PR branch was not changed.

## Scope against the plan

Plan `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, section 4.1 "Crash pages, route errors and maintenance", PR 2: "Account: `global-error.tsx` (IDS-31 Account, CSW-39)".

| Row | Expected | Found |
| --- | --- | --- |
| IDS-31 (Account half) | `apps/account/src/app/global-error.tsx` exists | Added. It renders `GlobalErrorPage product="account"`. The LAX Admin/shop-admin half of IDS-31 is out of scope for this PR, as the plan says. |
| CSW-39 | Same file check as IDS-31 | Met. |
| 4.1 fix shape | Shared inline-styled page, LAX mark as inline SVG, plain `<main>` with an inner live region, "Try again" and "Go to the {product} home page", `lang="en-GB"` | All present in the rendered page (checked live, see below). |

The diff stays in scope: one 30-line wrapper, its test, the `axe-core` dev dependency, and the matching lockfile entry (the second commit trims the lockfile to that entry only).

## Owner rules

- **One LAX identity:** plain LAX mark, the same neutral page as every other product's crash page.
- **One accent per product (teal for Account):** the page uses the neutral ink and grey palette from `GLOBAL_ERROR_PAGE_COLORS`. No other product's accent appears. The teal accent isn't used either, which is consistent with the shared design from #1623.
- **Montserrat/Outfit only, and global-error loads the fonts itself:** confirmed in the production build. `app-build-manifest.json` gives `/global-error` its own CSS chunk (`aaf82e5f…css`, 836 B). That chunk holds only the Montserrat and Outfit `@font-face` rules and the `__variable_*` classes, and `next-font-manifest.json` lists both woff2 files for `src/app/global-error`. In the browser, `document.fonts` reports `montserrat` and `outfit` as loaded. The h1 computes to `montserrat`, the body to `outfit`, and there's no system-ui fallback.
- **Logo:** the lax.art logo isn't touched. Account shows the plain LAX mark.
- **Established design / no unintended visible change:** Account had no crash page before, so it showed Next's bare default. This is the intended visible change.

## Checked live (production build, real Next server)

`next build` on the PR, plus a throw-away local patch that made the root layout throw when an `x-crash` header is set (reverted, never committed). Then `next start`, requesting a path with the header. The server answers 500 with `<meta name="viewport" content="width=device-width, initial-scale=1">` and the font preloads, and the client renders the shared page.

| Capture | Result |
| --- | --- |
| Light, 1280px | White page `#fff`, ink `rgb(24,26,26)`, black primary button with white text, 44px actions. |
| Dark, 1280px (`prefers-color-scheme: dark`) | Page `rgb(18,20,20)`, text `rgb(237,237,235)`, inverted primary button. |
| Light and dark, 375px (mobile, touch) | No horizontal scroll (`scrollWidth` 375). The heading wraps cleanly and the actions wrap onto two rows. |
| Keyboard | The first Tab lands on "Try again" with a 2px outline and offset, clearly visible. |
| Title | "Something went wrong · LAX Account" |

Copy: "Something went wrong" / "We couldn’t load LAX Account. Try again in a moment." / "Try again" / "Go to the LAX Account home page" (`href="/"`). The copy uses curly apostrophes and British English, with no "Please".

## Accessibility

- axe-core 4.11.4 in Chromium against the live page, tags wcag2a/aa, wcag21a/aa, wcag22aa and best-practice, **with colour contrast on**: 0 violations in light and dark, at 1280px and 375px.
- One `<main>` landmark with no role override. `role="alert"` is on an inner wrapper. `<html lang="en-GB">`. The mark is `aria-hidden` and `focusable="false"`. The actions are a real `<button>` and a real `<a>`.

## Code quality

- The wrapper does exactly three things: report to Sentry once, import the app's fonts, and delegate to the shared page. It doesn't duplicate any styling. Its doc comment explains why it imports the fonts itself.
- It mirrors the established `apps/art` and shop-admin pattern (`montserrat.variable` and `outfit.variable` passed through), so SOLID and DRY are fine.

## Tests

- New `global-error.test.tsx` (5 tests): Sentry is called once with the error, `lang`, the font classes on `<html>`, the heading and sentence, the plain `main` and home link, the `reset` retry, and axe (contrast off in jsdom, as the comment says, and covered by the live browser check above).
- Account full suite: **123 files, 1087 tests passed** (`vitest run --maxWorkers=2`).
- `tsc -p apps/account --noEmit`: clean.
- `next build` (account): success.

## Guardrails run

All exited 0: `biome check .` (3 warnings, all pre-existing in `packages/staff-ui/src/display/changes-table.contrast.test.ts` and unrelated), `lint:ui-guardrails`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:compositor`, `lint:test-mocks`, `lint:datetime`, `ci:shop-architecture` (includes `verify-account-theme`).

The lockfile merges cleanly with #1649, which adds the same `axe-core` entry to a different importer.

## Non-blocking notes

1. **Theme preference:** Account has an in-app light/dark choice (`THEME_INIT_SNIPPET`). The crash page follows only the device setting, because the root layout and its theme script didn't run. A user who picked light on a dark device sees a dark crash page. This is acceptable and matches the shared design and shop-admin, so I'm only noting it.
2. **Production console:** the console shows Next's generic "An error occurred in the Server Components render" message. That's expected for a server-side root failure and isn't caused by this PR.
