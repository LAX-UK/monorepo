Verdict: FIX FIRST

# Review of PR #1662: a 44px dialog close, and wide tables a keyboard can scroll (CSW-70, CSW-84)

Reviewed head `fa36f048`, merged locally onto `origin/main` at `2167ab99` with no conflicts. The PR branch was not changed. This review was done independently. A second opinion on top of the earlier note on this branch, and it reaches the same verdict.

## Does it match the plan and the audit?

Yes. Plan group 8, PR 2 says: "`@auction/ui`: dialog close at 44px (CSW-70). The table wrapper is focusable, and Bid's table copy is deleted (CSW-84)."

- **CSW-70:** the default `DialogContent` close is now a 44×44 box. Measured in Chromium on `main` and on this branch, with Bid's real CSS: the box goes from 16×16 to 44×44, and the icon centre stays 25px from the top and right edges at 1280px and 375px, in light and dark. The icon, opacity and colour are unchanged.
- **CSW-84:**
  - The kit `Table` wrapper is `tabIndex=0`. With a `TableCaption` it is a `<section>` named by the caption, or by `aria-label` if there is no caption. With neither, it stays a plain focusable `div`, so there is no anonymous landmark.
  - The legal policy tables get the same wrapper, plus the legal pages' focus outline.
  - Bid's unused local copy of the table (`apps/web/src/components/ui/table.tsx`) is deleted. Nothing imports it, and `apps/web` `tsc` passes.
- **Reach:** the kit `Table` is used by five LAX Account tables, all with a `TableCaption`, so each becomes a named region. `DataTable` (`scrollContainer={false}`) is unchanged. The `closeClassName` overrides still win through `cn` / tailwind-merge:
  - Shop's `shop-viewer__close` already sets its own 44px with doubled specificity.
  - `marketing-prompt-dialog` and Account's `sale-request-dialog` set their own size and position.
  - Staff dialogs, the drawers and the palette hide the button (`hidden`).
  - `lot-quick-look` uses `hidden sm:inline-flex`, and its icon stays centred.

## Owner rules

- **No accent, font, logo or token changes.**
- **Unintended visible change: there is one.** See blocker 1. The PR body says "At rest nothing looks different: 0 pixels changed". That holds for a closed or unfocused dialog. It does not hold for a dialog that opens with the Close button focused.

## Blocker

### 1. The close button's focus ring is now a 44px square, drawn on open by mouse or touch

- Radix moves focus to the first tabbable element in `DialogContent` when a dialog opens. `Close` is rendered after `children`, so it gets focus whenever the content has nothing focusable before it, such as a text-only notice or confirmation.
- The button styles focus with `focus:` rather than `focus-visible:`:

  ```
  focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:outline-none
  ```

  So the ring shows for pointer users too.
- On `main` that ring hugged the 16px icon. On this branch it is a 44px square ring flush with the dialog's top-right corner: the box starts 2px from each edge, and the 2px offset plus the 2px ring reach the edge.
- Reproduced in Chromium with a text-only `Dialog`, by pixel diff against `main`. 742 pixels differ at 1280px light and 1,198 at 375px dark. They are all the ring.
- **Fix:**
  - Change the three `focus:` utilities to `focus-visible:`. That fits the kit's other controls, which use `focus-visible` and the `ring` token.
  - Add a test that the class list has no bare `focus:ring`.
  - Keyboard users keep a visible ring, and pointer users see no change.

## Should fix (non-blocking)

1. **`TableCaption` id order.** `id={captionId}` comes before `{...props}`, so a caller's own `id` replaces it. The region's `aria-labelledby` then points at nothing, which leaves a broken reference and an unnamed `<section>`. No caller passes an id today. Put the context id after the spread, or use the caller's id for `aria-labelledby`.
2. **`aria-label` on two elements.** With no caption, `aria-label` names both the wrapper and the `<table>`, because `props` is still spread onto the table. Screen readers hear the name twice ("Sales, region … Sales, table"). That's acceptable for a region and table pair, but it's worth a comment, or move the label to the region only.
3. **Long titles under the close box.** A long `DialogTitle` reaches 25px from the right edge, and the close box now covers the last 46px. This overlap with the icon already existed. The bigger target now catches taps on the title's last word. Consider `pr-10` on `DialogHeader` in a follow-up.
4. **Account's local close patch is redundant.** Account's `sale-request-dialog.client.tsx:133` (`size-11 top-3 right-3`) now duplicates the kit and sits 10px off the shared position. Remove it in the Account adoption step, as the PR body says.
5. **Tab stops on desktop.** Every scroll-wrapped kit table is a tab stop even when nothing overflows. The plan asks for `tabIndex=0`, so this is accepted. A later refinement could set it only on overflow.

## Accessibility (verified in the browser)

- At 375px the table wrapper is `SECTION`, `tabindex=0`, named "Your works, newest first". Two ArrowRight presses scroll it 80px.
- The focus outline is ink in light (rgb 24,26,26) and off-white in dark (rgb 237,237,235). There is no page-level horizontal scroll.
- On `main`, Chromium already let the keyboard focus the overflowing wrapper, with no name. So the real gain is the region name everywhere, and focusability in Safari, which I didn't run.
- The new jsdom axe test for `Table` passes.

## Tests and gates (on the merge with `origin/main`)

- `packages/ui`: `vitest --maxWorkers=2`, 101 files and 910 tests pass. `tsc` passes. `build` passes.
- `packages/marketing-ui`: `vitest --maxWorkers=2`, 119 files and 773 tests pass. `tsc` passes. `build` passes.
- `apps/account` passes: 123 files, 1,087 tests, and `tsc`.
- `apps/art` passes: 114 files, 872 tests.
- `apps/shop` passes: 130 files, 811 tests.
- `apps/web`: `tsc` passes. `vitest` passes for `src/components/auth`, `marketing`, `sections/artwork`, `dashboard/submission-wizard` and `src/app/(marketing)`: 62 files, 323 tests, 10 skipped as on `main`.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps` and `staff-legacy-shell`: all pass.
- Screenshots: 16 shots (before and after, light and dark, at 1280px and 375px, of the table and the open dialog) were captured on a temporary, uncommitted Bid route. They aren't committed.

## Code quality

- Small and focused.
- The caption-id context is the least machinery that wires the name.
- The comments explain the "why".
- The `biome-ignore` on the legal wrapper's `tabIndex` is justified.

Once the `focus-visible` change is in, this is ready to ship.

## Fixes after review

These were fixed on `feat/ui-dialog-close-table-region` in `cd1fee83` and `a3185cd9`. Both reviews on this branch are covered: the first review's points and the second review's blocker 1 and should-fix 1 to 5. `origin/main` was merged in first (no rebase).

### Must fix

1. **A ringed box on every dialog opened by mouse or touch.** Fixed.
   - The close's `focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:outline-none` is now `focus-visible:` with the product ring token (`focus-visible:ring-ring`), like the shared `Button`.
   - Pointer users see no box when Radix focuses the close on open. A keyboard Tab to the close still draws the 2px ring, checked in Chromium.
   - Test: `dialog.test.tsx` checks that the close has no bare `focus:` utility and has `focus-visible:ring-2` and `focus-visible:ring-ring`.
2. **The title runs under the 44px target.** Fixed.
   - `DialogHeader` now reserves the corner. On a phone the title is centred, so it's inset on both sides (`px-7`) and stays centred. From `sm` the title is left-aligned, so only the right side is inset (`sm:pl-0`).
   - At 375px, "Remove this passkey from your LAX Account?" now ends 63px from the dialog's right edge. The close box starts 47px from it, so the title is clear even with the ring.
   - Test: `dialog.test.tsx` checks the header inset.

### Should fix

- **Caption id overridden by the caller.** Fixed.
  - A caller's own `TableCaption` `id` now wins and is used for the region's `aria-labelledby`. Otherwise the caption gets the generated id.
  - Test: `table.test.tsx` covers "keeps the region named when the caption carries its own id".
- **Found while fixing: the LAX Account build failed.**
  - The PR passed the caption id through `React.createContext` in `table.tsx`, which has no `"use client"`. `next build` for `apps/account` failed with `e.createContext is not a function` at `/account/portfolio/[product]/[id]`.
  - The id is now set on the caption with `cloneElement`, with no context, so the kit table renders from server components. `apps/account` `next build` passes.
- **Account's redundant local close patch.** Fixed.
  - `sale-request-dialog.client.tsx` no longer passes `closeClassName`, so its close sits in the shared position.
  - Its header's `pr-8` workaround becomes `pl-0` on the shared inset, so it stays left-aligned and clear of the close.
- **`aria-label` on two elements** (second review, should-fix 2).
  - Kept on both, with a comment in `table.tsx` saying why. The region is what a keyboard lands on, and the table keeps its own name for table navigation.
  - This is the same pairing the captioned case already has, because a caption names the table natively.
- **A tab stop when nothing overflows.** Left as is: the plan asks for `tabIndex=0`. The `ResizeObserver` follow-up still applies.

### Checks run

- `packages/ui`: `vitest --maxWorkers=2` passes (921 tests). `tsc` and `build` pass.
- `apps/account`: `vitest --maxWorkers=2` passes (1,087 tests). `next build` passes.
- `apps/web` `vitest --maxWorkers=2` over the dialog users (`auth`, `legal-entity`, `submission-wizard`, `sections/artwork`, `marketing`): 313 pass, 10 skipped as on `main`.
- `packages/marketing-ui` legal tests pass.
- `turbo typecheck` passes for `@auction/ui`, `@auction/account` and `@auction/web`, with dependencies.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `staff-legacy-shell`, `web-barrel-imports`, `client-boundary`, `test-mocks` and `deps`. All pass.

### Visual check

- What was rendered: the real `Dialog` and `Table` with LAX Account's compiled CSS.
- Where: light and dark, at 375px (touch) and 1280px.
- Results:
  - No ring on open.
  - The keyboard ring shows on Tab.
  - The title wraps clear of the close.
  - The table region is a `SECTION` named by its caption. It takes focus and shows its outline.
- These screenshots are not committed.
