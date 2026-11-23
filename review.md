Verdict: SHIP

# Review: PR #1607, StepUpDialog error slot and StepUpNotice export

Head reviewed: `79fc9d0f`. Base: `origin/main`.
Spec: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md`, section 1.1, PR 1:
"staff-ui: `StepUpDialog` `error` slot, export `StepUpNotice`, and document the Cancel rule. No visible change."
Rows: STF-2, STF-4 (kit half), STF-61 (kit docs half).

## Checks run

| Check | Result |
| --- | --- |
| `packages/staff-ui`: `vitest run --maxWorkers=2` | Pass. 88 files, 733 tests. `step-up.test.tsx`: 13 tests. |
| `packages/staff-ui`: `biome check .` | Pass. 3 warnings, all in `changes-table.contrast.test.ts`, not touched by this PR. |
| `biome check` on the changed files | Pass, no findings. |
| `packages/staff-ui`: `tsc --noEmit` | Pass. |
| `packages/staff-ui`: build (`tsc -p`) | Pass. |
| `turbo typecheck` for `@auction/shop-admin` and `@auction/web` (37 tasks) | Pass. |
| LAX Admin vitest, step-up and action files (14 files, incl. refund dialogs, payouts, `admin-mutation-result`) | Pass. 135 tests. |
| Bid admin vitest, every direct kit `useStaffStepUp` consumer plus `lib/auth/step-up` (15 files) | Pass. 119 tests. |
| `@auction/shop-admin` `next build` | Pass. |
| `@auction/web` `next build` | Not finished. It compiled ("Compiled with warnings"), then the process was killed for lack of memory in this sandbox (exit 137). Not caused by the PR. tsc for the app passes. |
| `lint:ui-guardrails` | Pass. |
| `lint:staff-legacy-shell`, `lint:staff-route-composition` | Pass. |
| `lint:client-copy`, `lint:brand-name`, `lint:datetime`, `lint:deps` | Pass. |
| Browser captures (Playwright, Chromium, scale 1) | Done. See below. |

### Browser captures

A temporary Vite page (not committed) rendered the built kit with LAX Admin's `globals.css`.
States: default, pending, standard error (`error`), caller error (string), error then retry (pending with the error still shown),
and the hook path (first try, Cancel, second try with `alreadyReauthenticated`). Each in light and dark, at 1280px and 375px.

- No horizontal overflow at 375px or 1280px. The dialog sits 16px from each edge at 375px.
- Danger Notice contrast: 6.2:1 light, about 7.4:1 dark. Both pass AA.
- Focus starts on Cancel with an error shown. The error takes no focus. In pending, Cancel is disabled and focus is on
  "Sign in again", as on main.
- Focus ring visible on Cancel in both themes (2px solid, ink in light, near-white in dark).
- Tab stays inside the dialog (6 presses). Escape closes it and returns focus to the trigger.
- Hook path: the first try shows no alert. The second try shows exactly one `role="alert"` and no toast.
- Default state with no `error` looks the same as before. The body is now a one-child flex column, so nothing moves.
- Fonts fell back to the system face in the harness (no `next/font`). This does not affect the review.

## What is right

- Matches the plan item. `error` slot on `StepUpDialog`, `StepUpNotice` exported from `src/index.ts` (the only `"."`
  export, so no exports-map change is needed), and the Cancel rule written into `ConfirmActionDialog` JSDoc, the kit README
  and the FRM-12 kit line of `staff-design-standard.md`.
- No visible change for current consumers. `error` is optional. LAX Admin `use-admin-action.client.tsx` and the 11 Bid
  `useStaffStepUp` callers compile and pass unchanged.
- Reuses the kit `Notice` (`tone="danger"`, `alert`). No new tokens, no new styles.
- One live region. The Notice is `role="alert"`, named by its title. The dialog keeps its own title and description.
  No toast is fired.
- The failure copy (`STAFF_STEP_UP_FAILED`) is the same text Bid's `handleStaffStepUp` toasts today, so PR 2 can drop the
  toast without new words.
- Tests cover: error shown as a danger alert inside the dialog, no alert without an error, the hook's failed and
  not-failed paths, and axe (WCAG 2.2 AA tags) on the three dialog states and on `StepUpNotice`.

## Blocking findings

None.

## Non-blocking findings

1. **Small scope extension.** `useStaffStepUp({ alreadyReauthenticated })` and the exported `STAFF_STEP_UP_FAILED`
   (`packages/staff-ui/src/panels/step-up.tsx:31`, `:167`) are not named in plan PR 1. They are small and they are what
   PR 2 needs to stop the STF-2 toast, so keeping them here is reasonable. Say so in the PR description so PR 2's
   reviewer knows where the "stop toasting" half lives.
2. **Failure copy and the primary button disagree.** With the standard error the Notice says "Sign out, sign back in,
   then try the action again", but the primary button still says "Sign in again" and runs the same re-auth that just
   failed (`step-up.tsx:33`, `:99`). The hook doc says it opens "instead of sending the person round again", yet one click
   does exactly that. Not a regression: no app uses it yet. Fix before PR 2 adopts it: either reword the detail to fit the
   button ("Sign in again. If this keeps happening, sign out and back in."), or, when `error` is set, offer a sign-out
   action instead of re-auth.
3. **`error?: React.ReactNode` with a `true` sentinel** (`step-up.tsx:66`, `:69`). It works because `ReactNode` includes
   booleans, but the type does not say that `true` means something. Clearer: `error?: true | React.ReactNode` in the type,
   or a separate `failed?: boolean` prop.
4. **A caller's error has no detail line.** A string or node becomes the Notice title only. That is fine for one-line
   messages. If PR 2 needs title plus detail, the caller has to build its own node, which loses the shared Notice. Consider
   `error?: true | React.ReactNode | { title: React.ReactNode; detail?: React.ReactNode }` when the need appears.
5. **Test gaps.** No test that the error clears when the dialog is closed and the hook is triggered again without a recent
   attempt, that `alreadyReauthenticated` is read at `handle` time (the ref), or that Cancel keeps initial focus when the
   error is shown. The browser run above confirms all three, but a unit test would keep them.
6. **Announcement order.** The alert is inside a dialog that opens at the same moment, so a screen reader may read the
   dialog name and description, then the alert. That is acceptable. If testing shows it is read twice or skipped, add the
   Notice's id to the dialog's `aria-describedby` and drop `alert` for the case where it is present at open.
7. **STF-61 "defaults".** The row says "docs and defaults". The default `cancelLabel` was already "Cancel", so docs are
   enough. The app-side wording fixes stay in plan PR 4.
