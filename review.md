Verdict: FIX FIRST

# Review: PR #1666, "one lax RouteErrorState with a reference line, one report and one announcement rule (4.1 PR 4 kit)"

Reviewed head `615825df` (merge-base `2167ab99`). It merges cleanly onto current `origin/main` (`d2b23256`, 2 commits ahead). CI on the head is green apart from `browser-gates`, which was still running.

## Summary

The PR matches the plan: group 4.1, PR 4, kit part. It adds a lax `RouteErrorState` on `EmptyState` that uses the shared copy table and shows a "Reference {digest}" line. It reports through a callback, so the kit has no Sentry dependency. The copy, the action order, the way-home labels and the visuals are right, and every gate passes.

One thing blocks. The section form (h2/h3) relies on a `role="status"` live region that is mounted together with its content. Screen readers announce that unreliably, and CSW-52's "one announcement rule" is the reason this component exists. Two smaller items should go in the same pass: a copied hook, and a test that can't see the real announcement.

## Plan and audit fit

| Row | Plan or audit ask | In this PR |
| --- | --- | --- |
| IDS-34 | One route-error component: "Something went wrong", "Try again", the way home, and a reference | Yes |
| CSW-47 | "Go to the {product} home page", and Account's "Go to my account" | Yes: `homeLabel` and `homeHref` cover Account |
| CSW-48 | The shared sentence "We couldn’t load this page. Try again in a moment.", with contractions and no "Please" | Yes: from `ERROR_STATE_COPY` |
| CSW-51 | "Reference {digest}" in small type | Yes: 12px in the muted colour, and only when there is a digest |
| CSW-52 | One rule: a full page focuses its h1, and a client-side swap is polite | The page half is done. The section half is not reliable (B1). |
| CSW-50 | Reporting through the app's `useReportRouteError` | Through a `report` callback, which is the right boundary for a kit with no Sentry dependency |

Owner rules: there's no navy (the primary button is ink), no new face, no logo change and no change to any existing component. Nothing renders this component yet, so nothing visible changes.

## Findings

### Blocking

**B1. The section form's polite announcement depends on a live region that is mounted with its content** (`packages/ui/src/lax/route-error-state.tsx:121`).
`<div role={isPage ? undefined : "status"}>` appears at the moment the boundary swaps in, already holding the title, the sentence, the reference and both buttons. A live region only reliably announces changes made *after* it is in the accessibility tree. When a region and its text arrive together, NVDA and JAWS with Chrome or Firefox usually say nothing, and VoiceOver is inconsistent. So on most set-ups the section error is silent. That is the "not at all" case CSW-52 lists for Shop. And when it does get announced, the region also reads both button labels.

Suggested fix (small):
- Render a visually hidden `<p role="status" aria-live="polite">` that is empty on the first render.
- In an effect, set it to the title and sentence, for example "Something went wrong. We couldn’t load this page. Try again in a moment." Set it again when `error` changes.
- Take `role="status"` off the wrapper, so the buttons are not part of the region.
- In the test, assert that the region is empty right after mount and holds the text after the effect. The current test (`route-error-state.test.tsx:110`) only checks that `role="status"` exists, so it would pass either way.

### Should fix in the same pass

**S1. The report-once hook is a copy of staff-ui's.** `useReportOnce` (`route-error-state.tsx:71-82`) is the same code as the body of `packages/staff-ui/src/display/route-error-state.tsx:60-70`, comments included. `@auction/staff-ui` already depends on `@auction/ui`. Export the hook once from `@auction/ui` (for example `useReportOnce`, from `lib/`) and use it in both. Otherwise any fix to the double-effect guard has to be made twice.

### Non-blocking

- **N1. Digest parsing.** `error.digest?.trim()` drops a numeric digest. `readNextErrorDigest` in `@auction/observability`, which Sentry tagging uses, accepts one. Next gives strings today, so nothing breaks. A one-line `typeof digest === "string" || typeof digest === "number"` guard keeps the visible reference and the Sentry tag the same.
- **N2. Two announcement rules remain in the kit.** CSW-52 asks for one rule in `EmptyState`'s error variant. That variant is still an assertive `role="alert"`, and `apps/art/src/app/error.tsx` uses it. The PR is right not to change `EmptyState` here. The lax.art adoption PR should move that route onto `RouteErrorState`, and a later kit PR can then retire `variant="error"`, so only one rule is left.
- **N3. Page form and the `main` landmark.** Callers have to supply `<main>` around the page form. Add one line to the JSDoc (as `CatalogueRouteError` does), so the four adoption PRs don't each work it out.
- **N4.** `className="[&_h1]:outline-none"` only suppresses the ring for the programmatic focus on a `tabIndex=-1` heading. That's fine, because the heading can't be reached with Tab.

## Verification (run by the reviewer on the PR head)

- `packages/ui`: `vitest run --maxWorkers=2`. 101 files and 918 tests pass, including the 14 new ones.
- `packages/ui`: `tsc --noEmit` and `build` pass.
- `biome check packages/ui/src/lax`: clean.
- Guardrails: `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `compositor` and `test-mocks` all pass.
- Visual check: I rendered the real component server-side under LAX Account's `globals.css`, compiled with Tailwind 4, in Chromium at 1280px and 375px, light and dark. I rendered it as a lax.art page (h1) and as an Account section (h2, "Go to my account") under a page h1.
  - The askew plate, the title, the sentence and "Reference 2718281828" in small muted text appear in that order. "Try again" (ink) comes first, then the outlined way home.
  - At 375px the buttons share the row, and there's no horizontal scroll in either theme.
  - No navy and no new face.
- axe in the browser (WCAG 2.0–2.2 A/AA, contrast included) on that page found no violations in light or dark at either width. Contrast is checked once the theme transition has finished.
- Not run: e2e. Nothing renders this component yet.

## Fixes after review

Fixed on `feat/ui-route-error-state` in `10cdc013`, after merging `origin/main` in (merge, no rebase).

- **B1 (section announcement), fixed.** The wrapper no longer has `role="status"`. The section form renders a visually hidden `<output aria-live="polite" aria-atomic="true">` that is empty on the first render and is filled on the next frame with "{title}. {sentence}", so the region is in the accessibility tree before its text arrives. The buttons are outside the region. A new error clears and refills it, so it is announced again. Tests: the region is empty right after mount and then holds the title and sentence; it does not contain the Try again button; a new error is announced again. The page form is unchanged (focus on the h1, no status, no alert).
- **S1 (copied hook), fixed.** `useReportOnce` is now exported once from `@auction/ui/lib/use-report-once` (with its own tests: inline callback, StrictMode double effect, a new error, no callback). Lax `RouteErrorState` and staff-ui's `RouteErrorState` both use it. staff-ui's tests (832) still pass.
- **N1 (numeric digest), fixed.** The digest is read like `readNextErrorDigest`: a finite number or a non-blank string. The public prop type stays `Error & { digest?: string }`, so existing `report` callbacks still type-check. Tests cover a numeric digest and a blank one.
- **N2 (two announcement rules in the kit), not changed here, as the review says.** Moving `apps/art/src/app/error.tsx` onto `RouteErrorState` belongs to the lax.art adoption PR, and retiring `EmptyState`'s `variant="error"` to a later kit PR.
- **N3 (`main` landmark), fixed.** The JSDoc now says the page form renders no landmark and goes inside the route's `<main>`.
- **N4, no change needed.** The outline suppression only applies to the programmatic focus on a `tabIndex=-1` heading.

Verification: `packages/ui` vitest (`--maxWorkers=2`) 104 files, 940 tests pass; `packages/staff-ui` 832 tests pass; `tsc --noEmit` and `build` pass in both; `biome check` clean; `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `compositor`, `test-mocks` and `staff-legacy-shell` pass. Screenshots (not committed) of the page and section forms under Account's compiled `globals.css`, light and dark, at 1280px and 375px: no visible change, no horizontal scroll, no navy.

## Final recheck (head 10cdc013)
Verdict: SHIP

I re-read the whole review: the FIX FIRST review of `615825df` (B1, S1, N1 to N4) and the "Fixes after review" section. Then I checked the current PR head `10cdc013`. It hasn't changed since the fixes, and it merges cleanly onto `origin/main` `ae0a039d`. #1659 and #1671 have landed in `packages/ui` since the review.

### Every finding

| Finding | Status on `10cdc013` |
|---|---|
| **B1** The section's live region was mounted with its text | **Fixed.** The wrapper has no role. The section form renders an `sr-only` `<output aria-live="polite" aria-atomic="true">` that is empty on the first render and filled on the next frame. In Chromium, a MutationObserver installed before the app ran saw it mount as `''` and then fill with "Something went wrong. We couldn’t load this page. Try again in a moment." It holds no button. Tests cover: empty after mount, then filled; no Try again inside; a new error announced again. |
| **S1** Copied report-once hook | **Fixed.** `useReportOnce` lives once in `@auction/ui/lib/use-report-once` (exported in `package.json`, with its own tests). Lax and staff-ui `RouteErrorState` both import it, and staff-ui's copy is deleted. |
| **N1** Numeric digest | **Fixed.** A finite number or a non-blank string, as `readNextErrorDigest` reads it. Tests cover numeric and blank. |
| **N2** Two announcement rules in the kit | **Deferred, as the review asked.** That's the lax.art adoption PR, then a later kit PR to retire `variant="error"`. |
| **N3** `main` landmark | **Fixed** in the JSDoc. |
| **N4** Outline suppression | No change needed. |

### Checks on the head

- `packages/ui` `vitest run --maxWorkers=2`: 104 files, 940 tests pass. On the head merged with `origin/main` `ae0a039d` (not pushed): 105 files, 957 tests pass, and `tsc` is clean.
- `packages/staff-ui` `vitest run --maxWorkers=2`: 97 files, 832 tests pass.
- `tsc --noEmit` passes in `ui` and `staff-ui`, and `turbo run build` for both passes (5 tasks).
- `biome check packages/ui/src packages/staff-ui/src`: no errors. There are 3 warnings, all in `changes-table.contrast.test.ts`, which this PR doesn't touch.
- All 22 `lint:*` guardrails pass.
- CI on `10cdc013`: all 38 checks pass or are path-skipped. That includes `ci-result`, `browser-gates`, `art-browser-gates`, `account-browser-gates`, `ui-chromium` and `static-checks`. `browser-gates` was still running at the first review, and it has now passed.
- **Screenshots** (not committed): the real component under Account's `globals.css` compiled with Tailwind 4, in Chromium, light and dark at 1280px and 375px, as a lax.art page (h1) and as an Account section (h2, "Go to my account") under a page h1.
  - The page form focuses the h1. The section form leaves focus on the body.
  - There are no `role="alert"` elements.
  - "Reference 2718281828" is 12px, in muted grey (`#5b5e5e` light, `#a4a7a7` dark).
  - "Try again" is ink, then the outlined way home.
  - There's no horizontal scroll at 375px in either theme, and no navy.
  - axe (WCAG 2.0 to 2.2 A/AA) finds only `document-title`, which comes from the harness page, not the component.

Nothing new is broken. Ship it.
