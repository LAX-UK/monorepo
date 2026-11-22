Verdict: SHIP

# Review of #1595: MediaPlaceholder tone="dark" is dark in light theme

Plan: phase-4 fix plan, group 4.6 PR 3 (NEW-2). Reviewed head `23a8103e` against `origin/main` `aece38ae`.

## Plan conformance

- NEW-2 asks for the dark tone to draw with lax role tokens (`lax-sunken` surface, `lax-line` hatch, `lax-muted` label)
  under a dark colour scheme on the placeholder root, with `light` and `auto` unchanged.
  `packages/ui/src/components/ui/media-placeholder.tsx:32-52,74` does that, and
  `packages/branding/public/lax-system.css:20,178-184` declares the token block on `[data-lax-scheme], :root` with
  `color-scheme` per scheme. The deviation from the plan's wording (a `data-lax-scheme` attribute plus token
  re-declaration, instead of a bare `[color-scheme:dark]` class) is explained in the PR and is needed for the dev
  pipeline. Closed in light theme.
- `light` and `auto` are unchanged: measured identical to main in light and dark, 375px and 1280px.
- No other product uses `tone="dark"` (checked: only `gallery-media-placeholder.tsx:20`, `deferred-live-iframe.tsx:62`,
  `(task)/onboarding/recommendations/page.tsx:108`, all in Bid web). No accent, no new value, no face change.

## Findings (none block)

1. **The dark tone also changes in dark theme, and the PR body says it does not.** The PR body ("Who sees it") says the
   two other `tone="dark"` users "change only in light theme", and the plan's risk line says the same. Measured on the real
   Bid web app in dark theme:
   - main: surface `rgb(45,47,46)`, hatch `rgb(82,82,82)`, label `rgb(201,197,188)`, the same as the `auto` tone.
   - this PR: surface `rgb(20,22,22)`, hatch `rgb(43,46,46)`, label `rgb(164,167,167)`.

   This follows from the plan's own choice of lax tokens (`--lax-sunken` dark is `#141616`, not Bid's `#2d2f2e`), so it
   is in scope for NEW-2 and not a code defect. But the PR body's own "After, dark" evidence shows the change while its
   summary denies it. Before merge, correct the body and add dark-theme before/after for the live-stream poster and
   onboarding recommendations (design rule 1). Also note that the dark hatch drops from about 1.7:1 to about 1.3:1
   against its surface, so the hatch is barely visible in both themes. It is decorative and the label keeps about 7.4:1,
   so this does not fail WCAG, but design may want to see it.
2. **The Lightning CSS explanation only holds in dev (nit).** In the production `next build`, the CSS keeps native
   `light-dark()` (`:root,[data-lax-scheme]{--lax-canvas:light-dark(...)}` and `[data-lax-scheme=dark]{color-scheme:dark}`),
   with no `--lightningcss-*` switches. The re-declaration works in both pipelines, so the fix is sound. Only the comment
   in `lax-system.css:173-176` and the PR body are worded as if the transform always runs.
3. **The re-declaration resets every lax token inside a scoped element (heads-up).** Any ancestor override of a `--lax-*`
   token, such as a future density or product override, is ignored inside `[data-lax-scheme]`. Today the only scoped
   element is the placeholder, which reads three colour tokens, so nothing breaks. The header comment should mention it
   before the attribute is reused for larger subtrees.

## Conflicts with the other PRs

- **#1596 conflicts textually** at `media-placeholder.tsx:114-115` (`font-mono`→`font-label` on one line,
  `LABEL_CLASS`→`LABEL_CLASS[tone]` on the next). Resolution: keep both. Plan order puts this PR (4.6 PR 3) first.
- `gallery-media-placeholder.test.tsx` is edited here, and #1594 edits the component next to it. They do not conflict.

## Verification (run by the reviewer)

- `@auction/ui` vitest: 89 files, 828 tests pass. `@auction/branding` vitest: 14 files, 351 tests pass. `tsc` for both:
  pass. `biome check`: pass.
- `apps/web` vitest for gallery, saleroom, lot-page, marketing, `src/app` (includes `lax-system-tokens.test.ts`) and
  `src/test`: 134 files, 792 passed, 10 skipped. `tsc --noEmit`: pass. `pnpm lint`: pass.
- `next build` (web): pass. The production CSS contains the scope selector and `bg-\(--lax-sunken\){background-color:var(--lax-sunken)}`.
- Playwright on the real Bid web dev server, temporary uncommitted route with the three tones and the real
  `GalleryLightbox` (image held or 404); light, dark, 375px and 1280px:
  - **main, light:** the viewer placeholder is `rgb(243,243,243)` with label `rgb(82,82,82)`, a light box in the black
    viewer.
  - **this PR, light and dark:** viewer placeholder `rgb(20,22,22)`, label `rgb(164,167,167)`, `data-lax-scheme="dark"`.
  - A11y unchanged: focus stays in the viewer, Escape closes. Reduced motion: the skeleton animation runs at 0.01ms.
- Tests: unit tests in `@auction/ui` (scope plus classes per tone) and a CSS contract test in `@auction/branding`. Right
  level. The resolved colour is only provable in a browser, which the reviewer did above.
