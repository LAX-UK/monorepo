Verdict: SHIP

# Review: PR #1610, `DetailPage` reference beside the title (STF-56 kit, plan group 1.5 PR 1)

Reviewed head `281c3615` (`fix/staff-ui-detail-page-reference`) against `origin/main` `0025b9df`.
Independent review: every check below was rerun in a clean worktree. Nothing on the PR branch was changed.

## Scope against the plan

- Plan 1.5 PR 1 asks for "staff-ui: the `DetailPage` `reference` prop (STF-56 kit)", and the fix text says "a `DetailPage`
  `reference` prop that shows `CopyableId` beside the title". The PR does exactly that: `DetailPage.reference`
  (`{ value, label }`), a `PageHeader.reference` slot between the `h1` and `status`, and the `DetailPageReference` type.
- No app adopts it. The app halves (1.5 PRs 2 to 6) are named in the body and left alone.
- Docs: README and the staff design standard's PRD-4 **Kit** line are updated. No other doc or file is touched.
- No money or dates in this change, so the pence and `@auction/datetime` rules do not apply.

## Checks run

| Check | Result |
| --- | --- |
| `packages/staff-ui` `vitest run --maxWorkers=2` | 88 files, 735 tests passed |
| `packages/staff-ui` `biome check .` | clean (3 warnings, all in the untouched `changes-table.contrast.test.ts`, also on `main`) |
| `packages/staff-ui` `tsc --noEmit` and `build` | pass |
| `apps/web` and `apps/shop-admin` `tsc --noEmit` | pass |
| `apps/shop-admin` `vitest run --maxWorkers=2` | 182 files, 1985 tests passed |
| `apps/web` admin `vitest run --maxWorkers=2 src/components/admin src/app/admin src/lib/admin` | 448 files, 3267 tests passed |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, `lint:legal-names`, `lint:deps`, `lint:test-mocks` | all pass |
| Branch merged onto current `main` (it predates #1607, which also touched `staff-ui`) | merges cleanly; on the merged tree `staff-ui` `tsc` passes and `vitest` passes (88 files, 743 tests) |
| GitHub CI on the head | all required checks green, `ci-result` success |

## Screenshots and browser checks (taken for this review)

A throwaway preview bundled the kit source with the LAX Admin token stack (`apps/shop-admin/src/app/globals.css`) and the
self-hosted Outfit and Montserrat. Playwright, Chromium, light and dark, 1280px and 375px, in seven states: order with
status, meta and primary action; a long `pi_…` reference; read-only; loading; error; no access; and a plain `CopyableId`
cell (to confirm the default is unchanged).

- No console errors or warnings and no horizontal scroll in any of the 28 captures.
- The reference sits between the title and the badge at 1280px. At 375px it wraps under a long title and the long `pi_…`
  value shortens in the middle.
- Read-only shows reference, status, then "View only". Loading and error keep the reference over the skeleton and the
  error card. No access shows no reference.
- The plain `CopyableId` cell still renders in its previous monospace style, so the existing consumers
  (`admin-copy-field.tsx`, `payment-quick-view.tsx`, `zoho-mirror-badge.tsx`) do not change.

Keyboard and a11y, both themes:

- Tab order: the copy button, then the primary action. The button name is "Copy order ID", and it keeps that name after
  copying, so the announcement is not said twice.
- Enter on the focused button puts exactly `LAX-10432` on the clipboard, shows the ✓, and the polite live region reads
  "Order ID copied". After 1.5s the icon and the region reset.
- The focus ring is visible: 2px solid, `rgb(24,26,26)` in light and `rgb(237,237,235)` in dark.
- Contrast on the page canvas: the reference text is 6.11:1 in light and 7.69:1 in dark. The copy icon is 5.17:1 and
  5.72:1 (3:1 needed). The target is 24×24px (WCAG 2.5.8).
- One `h1`, and the reference is not part of its name. The PR's axe tests (WCAG 2.2 AA, full access and read-only) pass.

## Findings

1. **No blocking findings.** The change is additive and optional. Every existing `DetailPage`, `PageHeader` and
   `CopyableId` consumer renders as before (typecheck, app tests and the default-face capture).
2. **The `face` prop is justified, but record the decision.** `CopyableId face="interface"` adds a second look for the
   same component: Outfit at 13px, muted, tabular figures. It is a fair reading of plan design rule 5 ("Montserrat and
   Outfit only… That includes monospace"), and the standard's typography rule allows "a monospace or tabular style" for
   IDs. Still, the default stays `font-mono`, which is Tailwind's `ui-monospace` stack (no app defines `--font-mono`; see
   NEW-1). So every other `CopyableId` still breaks rule 5. Follow-up, not this PR: when NEW-1 or a later kit PR deals
   with monospace, flip the default to `interface` and drop the prop. Nothing in the plan does that today, so it should
   be logged as a follow-up.
3. **The full value of a shortened reference is mouse-only (pre-existing).** `TruncatedText` shows the tooltip on hover.
   The span can't take focus, so keyboard and touch users can't see the middle of a long `pi_…` reference. Copying still
   gives the full value, and the full text is in the DOM for screen readers, so nothing is lost. This is existing kit
   behaviour, not a regression, but it shows up more now that long references sit in a header. Worth noting for the
   1.5 PR 6 Bid lot and sale work.
4. **Test nit.** `"shows the record's reference beside the title"` checks that the class string contains `font-staff`
   and does not contain `font-mono`. That tests the implementation, not what renders. It's fine for a kit unit test, and
   the browser capture above confirms the face that actually renders. No change needed.
5. **Clean code.** `DetailPage` owns the access rule (left out when `access="denied"`, like status and meta), and
   `PageHeader` only places a node. That's the right split of responsibilities. The JSDoc on `reference` explains how
   the label gives the button name ("Copy order ID") and the announcement ("Order ID copied").
