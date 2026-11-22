Verdict: SHIP

# Review of #1592: notify keeps Undo and uses the kit toast durations

Plan: phase-4 fix plan, group 1.2 PR 2 (STF-63, STF-64, CSW-64). Reviewed head `4df0210e` against `origin/main` `aece38ae`.

## Plan conformance

- STF-63 (broken): `apps/web/src/lib/ui/notify.ts:22-31` builds every kind's options in one `toastOptions()`, which now
  forwards `action` and `cancel`, so the Undo passed by `use-category-actions.tsx`, `use-artist-actions.tsx` and
  `use-failed-job-actions.tsx` reaches Sonner. Closed.
- STF-64 / CSW-64: durations come from the kit (`TOAST_DURATION_MS` 5s, `UNDO_TOAST_DURATION_MS` 10s when the toast has a
  button), the hard-coded 6000/8000 in `use-unread-notifications.ts` and `admin-cannot-buy.ts` are removed, and the three
  direct `sonner` imports the row names (plus the kit sheet) go through `notify`. `sonner-import.contract.test.ts`
  guards it. Closed. The row allowed "forward `action`, or call kit `toastUndo`"; forwarding is the smaller change and
  keeps `notify` the one chokepoint.
- No shared component changed. Explicit `duration` overrides are still honoured (`delivery-panel.tsx:198`).

## Findings (none block)

1. **Kit sheet demo changes kind (nit).** `apps/web/src/components/admin/kit/sheet-feedback.tsx:114` replaced the neutral
   `toast("Settings saved")` with `notify.success(...)`, so the reference sheet's plain-toast example now shows the
   success icon. `notify` has no neutral kind, so this is the closest match; the PR body's "the toasts look the same"
   is not quite true for this one demo.
2. **Error toasts without a button now last 5s instead of 8s.** This is what the plan sets out, and errors staff must act
   on move out of toasts in 1.2 PRs 3-4. Until those land, a Bid admin error toast is 3s shorter. Noted, not a defect.

## Verification (run by the reviewer)

- `apps/web` full vitest (`--maxWorkers=2`): 1564 files, 10483 passed, 10 skipped. `tsc --noEmit`: pass.
  `pnpm lint` (biome + app checks): pass. `check-test-mocks`, `check-web-guardrails`, `check-ui-guardrails`,
  `check-brand-name`: pass.
- Playwright on the real Bid web dev server, temporary uncommitted route calling
  `notify.success("Prints archived", { action: Undo })` as `use-category-actions.tsx` does; light, dark, 375px and 1280px:
  the toast shows the "Undo" button in all four. Measured lifetime: Undo toast 10.0s, plain toast 5.4s (5s plus the exit
  animation).
- Conflicts with the other six PRs in this batch: none.
- Tests sit at the unit layer (`notify.test.ts`) plus a source contract test. Right level.
