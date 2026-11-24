Verdict: FIX FIRST

# Review: PR #1667, "fields on phones keep the kit's 16px text, with no local 14px overrides (CSW-2)"

Reviewed head `21ce884b` (merge-base `2167ab99`). It merges cleanly onto current `origin/main` (`d2b23256`, 2 commits ahead).

## Summary

The PR matches the plan: group 6.1, PR 2, "Bid web, lax.art and Account: drop the local `text-sm` overrides (the rest of CSW-2)".
- Every field it touches is correct. Each is 16px at 375px and 14px at 1280px, and the home alerts workaround is gone.
- Nothing else changes: no fonts, colours, accent, logo or motion.
- Tests, typecheck, build and guardrails pass.

One thing blocks. The PR sweeps the submission wizard and fixes its two provenance notes, but three more text areas in the same wizard keep the same `font-body text-sm` override. They stay at 14px on phones, so iOS still zooms when one is focused. This is the row the PR says it finishes ("the rest of CSW-2"), and the plan says the local `text-sm` overrides "are removed".

## Plan and audit fit

| CSW-2 field | Status |
| --- | --- |
| Bid onsite absentee and telephone forms (`fieldClass`) | Fixed. Inputs and text areas are 16px on phones, and the select trigger is a button, so it keeps `text-sm`. |
| Bid condition report note | Fixed: 14px to 16px at 375px |
| Bid phone number field (non-auth) | Fixed: 14px to 16px at 375px |
| Account sale request note | Fixed: 14px to 16px at 375px |
| lax.art enquiry message and artist application | Nothing to do. There's no local override, and #1648's shared `Textarea` already covers them. |
| Home alerts `max-md:text-base` workaround (CSW-1) | Removed. The kit's `text-lax-field` gives 16px. |
| Submission wizard provenance notes (found by the PR) | Fixed |
| **Submission wizard description, condition and reviewer notes** | **Missed (B1)** |

Owner rules: nothing visible changes at md and up. Nothing changes in Bid admin. There's no restyle beyond the text size the row names.

## Findings

### Blocking

**B1. Three text areas in the submission wizard keep the 14px override.** A JSX sweep of `apps/web`, `apps/art` and `apps/account` for text fields with a local `text-xs`/`text-sm`/`text-[<16px]` class finds three left, all `className="font-body text-sm"`:
- `apps/web/src/components/dashboard/submission-wizard/steps/details-step.tsx:82` "Description"
- `apps/web/src/components/dashboard/submission-wizard/steps/pricing-step.tsx:56` "Condition"
- `apps/web/src/components/dashboard/submission-wizard/steps/pricing-step.tsx:76` "Notes for reviewers"

In the same harness as the fields above, the "Description" text area computes to **14px at 375px**. The provenance notes, which the PR fixed, compute to 16px. These three fields are the wizard's longest free-text fields on a phone. Drop `text-sm` from all three, as the PR did in `provenance-step.tsx`, and extend the wizard test so it covers every step.

### Non-blocking

- **N1. The phone field's country search box is still 14px.** The country picker in `PhoneNumberField` is the kit `Combobox`, and its search box is `CommandInput`. `packages/ui/src/components/ui/command.tsx:59` sets `text-sm` with no mobile step, so iOS zooms when you type a country name. It's kit code, so it belongs with 6.1 PR 1 (CSW-1 kit part) as a follow-up, not in this PR. Worth logging, because this PR's evidence says the phone field is fixed.
- **N2.** The new class tests check for `text-base` and `md:text-sm` and for no bare `text-sm`. That's fine as a guard. A plain repo-wide check (like the sweep above) would have caught B1. Consider adding a `lint:ui-guardrails` rule that rejects `text-sm`/`text-xs` on `Input`/`Textarea` in client apps, outside `/admin`.

## Verification (run by the reviewer on the PR head)

- `apps/web`: `vitest run --maxWorkers=2` on the phone number field, condition report form, onsite, submission wizard and home alerts tests. 12 files and 46 tests pass.
- `apps/account`: `vitest run --maxWorkers=2 src/components/selling`. 4 files and 14 tests pass.
- `tsc --noEmit`: web and account clean.
- `turbo run build --filter=@auction/web --filter=@auction/account`: 37 tasks pass, including both `next build` runs.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `test-mocks`, `web-barrel-imports` and `client-boundary` all pass.
- Visual check: I rendered the real `Textarea`, `Input` and `PhoneNumberField` with the PR's exact class strings, under each app's `globals.css` compiled with Tailwind 4, in Chromium in light and dark at 375px and 1280px.
  - Computed font size at 375px: condition report note 16px, provenance note 16px, onsite input 16px, phone number 16px, Account sale request note 16px. The unchanged wizard "Description" (B1) is 14px.
  - At 1280px every field is 14px.
  - There's no horizontal scroll and nothing is clipped, in either theme.
- Not run: a physical iPhone, and e2e.

## Fixes after review

Fixed on `fix/field-text-local-overrides` in `228f3fa8`, after merging `origin/main` in (merge, no rebase).

- **B1 (three wizard text areas at 14px), fixed.** `text-sm` is dropped from "Description" (`details-step.tsx`), "Condition" and "Notes for reviewers" (`pricing-step.tsx`); each is now `className="font-body"`, as the provenance notes are. `step-labels.test.tsx` gains a test over every step (basics, details, pricing, provenance) that no text input or text area carries `text-sm`, `text-xs` or `text-[<16px]`. Putting `text-sm` back on "Description" fails it. Rendered with the kit `Textarea` under Bid web's compiled `globals.css`: all three are 16px at 375px and 14px at 1280px, in light and dark, with no horizontal scroll (screenshots not committed).
- **N1 (the phone field's country search box is 14px), not changed here.** It's the kit `CommandInput` (`packages/ui/src/components/ui/command.tsx`), so it belongs with 6.1 PR 1's kit follow-up, not this adoption PR. Logged here as the follow-up: give `CommandInput` the `text-base md:text-sm` step. Until then, the PR's "phone field fixed" covers the number input only.
- **N2 (a repo-wide guard), done.** `scripts/field-text-size-guardrail.mjs` (with `node --test` cases) runs in `lint:ui-guardrails`. It rejects a bare `text-sm`, `text-xs` or `text-[<16px]` on `Input`, `Textarea`, `TextInput`, `TextArea`, `input` or `textarea` (text types only, multi-line tags included) in `apps/web`, `apps/art` and `apps/account`, outside admin paths. Breakpoint-prefixed sizes (`md:text-sm`) pass. It finds nothing on the fixed branch and flags the two `pricing-step.tsx` fields on the old code.

Verification: `apps/web` vitest (`--maxWorkers=2`) on the submission wizard, phone number field, home and every test the PR touches: all pass. `tsc --noEmit` clean. `turbo run build --filter=@auction/web` (35 tasks, including `next build`) passes. `biome check` clean. `lint:ui-guardrails`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `test-mocks`, `web-barrel-imports` and `client-boundary` pass.

## Final recheck (head 228f3fa8)
Verdict: SHIP

I re-read the whole review: the FIX FIRST review of `21ce884b` (B1, N1, N2) and the "Fixes after review" section. Then I checked the current PR head `228f3fa8`. It hasn't changed since the fixes, and it merges cleanly onto `origin/main` `ae0a039d`. The commits that landed since then (#1668, #1671) touch only `apps/shop` and `packages/ui`, not the fields here.

### Every finding

| Finding | Status on `228f3fa8` |
|---|---|
| **B1** Wizard "Description", "Condition" and "Notes for reviewers" kept `text-sm` | **Fixed.** Each is now `className="font-body"`. `step-labels.test.tsx` checks every step (basics, details, pricing, provenance) for a `text-sm`, `text-xs` or `text-[<16px]` on a text field. Rendered in Chromium, all three are 16px at 375px and 14px at 1280px. |
| **N1** Country search box in `PhoneNumberField` is 14px | **Logged as a kit follow-up** for 6.1 PR 1 (`CommandInput` needs `text-base md:text-sm`), as the review asked. It's kit code and not in this PR's scope. The PR's "phone field fixed" covers the number input only, and the fixes section says so. |
| **N2** No repo-wide guard | **Done.** `scripts/field-text-size-guardrail.mjs` runs inside `lint:ui-guardrails`, and its `node --test` cases pass (5 of 5). |

I also ran my own check beyond the guardrail, which only reads inline tags. In `apps/web`, `apps/art` and `apps/account` (admin left out), no class constant holding `text-sm` or `text-xs` is passed to a field. The only shared one, onsite's `fieldClass`, is now `"font-body"`.

### Checks on the head

- `vitest run --maxWorkers=2`:
  - the 4 changed `apps/web` test files: 19 tests pass;
  - the wizard, phone field, artwork, condition report and home suites: 18 files, 77 tests pass;
  - `apps/account` `src/components/selling`: 4 files, 14 tests pass.
- `turbo run typecheck --filter=@auction/web` passes (34 tasks), and `apps/account` `tsc --noEmit` passes.
- `turbo run build --filter=@auction/web --filter=@auction/account` passes: 37 tasks, including both `next build` runs.
- `biome check` on the 16 changed files: clean.
- All 22 `lint:*` guardrails pass, including `ui-guardrails` with the new field rule.
- CI on `228f3fa8`: all 38 checks pass or are path-skipped. That includes `ci-result`, `browser-gates`, `account-browser-gates`, `ui-chromium`, `static-checks`, `build` and all 8 web vitest shards.
- **Screenshots** (not committed): the real wizard steps (details, pricing, provenance), `PhoneNumberField` and `ConditionReportRequestForm` under Bid web's `globals.css` compiled with Tailwind 4, in Chromium, light and dark, at 375px (touch) and 1280px.
  - At 375px all 15 text fields compute to 16px. That covers Medium, Dimensions, Signature note, Description, Asking price, Reserve, Condition, Notes for reviewers, the provenance and exhibition fields, the phone number and the condition-report note.
  - At 1280px all 15 are 14px.
  - There's no horizontal scroll, nothing is clipped, and there are no runtime errors in any of the four.
  - Nothing else changes visually: no font, colour, accent or logo changes.

Not run: a physical iPhone, and e2e beyond CI's browser gates.

Nothing new is broken. Ship it.

### Addendum: rechecked against newer `main` (`a445557a`)

`main` has moved on to `a445557a`, which includes #1674 (onsite and telephone amounts use the kit `MoneyInput`). #1674 touches `onsite-participation-forms.tsx`. `228f3fa8` still merges cleanly onto it, and the result still ships.

- The onsite `fieldClass` is still `font-body`. `MoneyInput` adds no local size, so it takes the kit's `text-lax-field`. `sale-telephone-booking-panel.tsx` (new on `main`) passes the field guard.
- **Tests (merged tree, `--maxWorkers=2`):**
  - `apps/web`: 36 files and 160 tests pass, including #1674's onsite, `lib/onsite`, `lib/forms` and telephone tests.
  - `apps/account` `src/components/selling`: 14 tests pass.
- **Static checks:** web and account `tsc --noEmit` is clean. `biome check` is clean. `turbo run build --filter=@auction/web --filter=@auction/account` passes 37 of 37 tasks. The 8 named guardrails and the field guard's `node --test` cases (5 of 5) pass.
- **Regression check:** putting `text-sm` back on "Condition" fails `step-labels.test.tsx` and `lint:ui-guardrails`. The file was restored afterwards.
- **Font sizes** under the built CSS, light and dark:
  - At 375px (touch) every field is 16px: the wizard's Description, Condition, Reviewer notes and Provenance, the condition report note, the onsite input, the phone number, `MoneyInput` and Account's sale request note.
  - At 1280px all of them are 14px.
  - There's no horizontal scroll.
