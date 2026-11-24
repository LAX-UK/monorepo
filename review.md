Verdict: SHIP

# Review of PR #1662: a 44px dialog close, and wide tables a keyboard can scroll (CSW-70, CSW-84)

## Update: re-reviewed at head `a3185cd9`

While this review was being written, the PR gained `cd1fee83`, `a3185cd9` and a merge of `main`. I re-ran everything on `a3185cd9` merged onto `origin/main` at `d2b23256`, with no conflicts.

What changed since `fa36f048`:

- **Blocker 1 is fixed.** The close ring is now `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`. In Chromium at 375px:
  - Opening the dialog with the mouse focuses Close with `:focus-visible` false and no ring.
  - Opening it with the keyboard gives `:focus-visible` true and draws the ring.
  - The ring uses the product `ring` token now, not `primary`.
- **Should-fix 1 is fixed.** A caller's own `TableCaption` id is now used for `aria-labelledby`, and it's tested.
- **A bug I missed is also fixed.** The first version used `React.createContext` in `table.tsx`, which LAX Account's server components import, so Account's build failed. The id is now set with `cloneElement`, with no context. Account's `next build` now passes (checked).
- **Should-fix 3 is done, and it's a new, intended visible change.** `DialogHeader` now has `px-7` (and `sm:pl-0`), so the title stays clear of the 44px close. Measured with a long title ("Remove this passkey from your LAX Account?"):
  - Desktop: the header's right inset goes from 25px to 53px.
  - 375px: both insets go from 25px to 53px, because the title is centred there.
  - This touches every kit `DialogHeader`: Bid's step-up, buyer-agent, onsite and submission-wizard dialogs, Account's passkey and sale-request dialogs, and the kit `ConfirmDialog`, whose body text sits inside the header. The commit message states it, so it's intended. Please add before and after screenshots to the PR body and correct "0 pixels changed", which no longer holds for headers.
  - **Polish:** only the title row meets the close box, so the inset could go on the first row (the title) rather than the whole header. Then descriptions and `ConfirmDialog` bodies would keep their full width. That's not blocking.
- **Should-fix 4 is done.** Account's `sale-request-dialog` drops its local close patch and now uses the kit position.
- **Should-fix 2 is documented in the code.** A comment explains why `aria-label` names both the region and the table.

Re-run on the new head:

- `packages/ui`: `vitest` passes (102 files, 921 tests). `tsc` passes. `build` passes.
- `apps/account`: `vitest` passes (123 files, 1,087 tests). `tsc` passes. `next build` passes.
- `apps/web`: `tsc` passes. `vitest` passes for the auth, legal-entity, artwork and submission-wizard dialog users (27 files, 113 tests).
- `biome` and the guardrail lints pass.

The original review, for head `fa36f048`, follows unchanged for the record.

---

Original verdict at fa36f048: FIX FIRST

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

## Final recheck (head a3185cd9)
Verdict: SHIP

Rechecked PR head `a3185cd9c9a2920fe000e01dd10ff8c9317855ce`, the head both earlier reviews' fixes landed on. I merged it locally onto the current `origin/main` at `1df7caeb`, with no conflicts. The PR branch was not changed.

### Blocking items from both reviews

- **The 44px ringed box drawn on open by mouse or touch** (first review, must-fix 1; second review, blocker 1): **fixed.**
  - The close uses `focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none`, with no bare `focus:`.
  - In Chromium, light and dark, at 375px (tapped) and 1280px (clicked), the dialog opens with Close focused, `:focus-visible` false, and no ring drawn.
  - Opened with the keyboard (Tab, then Enter), `:focus-visible` is true and the 2px ring is drawn. The ring is black on light and off-white on dark.
  - `dialog.test.tsx` covers this.
- **The title runs under the 44px target** (first review, must-fix 2; second review, should-fix 3): **fixed.**
  - `DialogHeader` has `px-7 sm:pl-0`.
  - With "Remove this passkey from your LAX Account?", the title ends 53px from the dialog's right edge and the close box starts 47px from it, at both 375px and 1280px.
  - Account's `sale-request-dialog` overrides the header with `pl-0 text-left`, so it stays left-aligned. It no longer has its own close patch.
  - The only other caller that passes `className` is `command.tsx` (`sr-only`).

### Should-fix items

- The caller's own caption id is used for `aria-labelledby`: fixed, and tested.
- `aria-label` naming both the region and the table: kept on purpose, with a comment.
- Account's local close patch: removed.
- Tab stop when nothing overflows: accepted under the plan.

### Checks on the merge with `origin/main`

- CI is green on `a3185cd9`, including `ci-result`, `build`, `test`, `static-checks`, `browser-gates`, `account-browser-gates` and web vitest 1 to 8.
- `packages/ui`:
  - `vitest --maxWorkers=2`: 103 files, 928 tests pass.
  - `tsc` and `build` pass.
- `packages/marketing-ui`:
  - `vitest --maxWorkers=2`: 119 files, 775 tests pass.
  - `tsc` and `build` pass.
- `apps/account`:
  - `vitest --maxWorkers=2`: 123 files, 1,087 tests pass.
  - `tsc` and `next build` pass.
- `apps/web`:
  - `tsc` passes.
  - `vitest --maxWorkers=2` over `auth`, `legal-entity`, `submission-wizard`, `sections/artwork` and `marketing`: 61 files, 313 tests pass, 10 skipped as on `main`.
- `biome check` on the changed files is clean.
- Guardrails, all passing: `ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps` and `staff-legacy-shell`.

### Screenshots

12 shots, not committed:
- The real kit `Dialog` and `Table`, bundled with LAX Account's compiled CSS, in light and dark, at 375px (touch) and 1280px.
- The dialog opened by pointer and by keyboard, and the captioned table.

Results:
- **Table:** the wrapper is a `SECTION`, `tabindex=0`, named "Your works, newest first". At 375px, two ArrowRight presses scroll it 80px, and the outline is drawn. There's no page-level horizontal scroll.
- **Dialog:** there's no ring on a pointer open, and the title is clear of the close.

### Not blocking

The PR body is still stale:
- It says "0 pixels changed", but the header inset is now a visible change.
- It says the caption id is "wired through context", but it now uses `cloneElement`.

Updating the body before merge would keep the record accurate.
