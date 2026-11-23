Verdict: FIX FIRST

# Review: PR #1655 — lax selects and text areas tell screen readers a field is required (CSW-16 kit)

Reviewed head `1460ac47` against `origin/main` `1edf444b`. It merges cleanly. This review did not change the PR branch.
Plan: `phase-4-fix-plan.md` 6.4, PR 1 ("`aria-required` on `NativeSelect` and `TextArea`, and the optional marking
rule").

## Summary

The design is right and small:
- It pulls `TextInput`'s existing rule into `fieldRequiredAttributes(field, nativeRequired)`.
- `NativeSelect` and `TextArea` now use it too, so a control inside a non-optional lax `Field` gets
  `aria-required="true"`. A control that sets native `required` is left to say it itself.
- `FORMS.md` and the `optional` prop's docs state the one marking rule: no asterisk, and the "Optional" tag via `Field`.
- The new test covers required, optional and native-required cases, with an axe pass.

Two CI failures come from this change, and both reproduce locally. Fix them before merging.

## Findings

1. **Blocking: `lint:client-boundary` fails** (CI job `static-checks`):
   `packages/ui/src/lax/index.ts: fieldRequiredAttributes comes from the client module packages/ui/src/lax/field.tsx`.
   `field.tsx` is `"use client"`, and the new export is a plain function re-exported from the server-safe barrel. Fix:
   move `fieldRequiredAttributes` into a plain module, for example `lax/field-required.ts` taking the
   `FieldContextValue` type, and export it from there (or from `@auction/ui/lax/helpers`). Alternatively, do not export
   it from the barrel at all: only the kit's own controls need it.
2. **Blocking: a Bid test fails** (CI `web vitest (8/8)`):
   `saleroom-register-to-bid.test.tsx` › "leaves validation to the form, not the browser" asserts the "Buying as"
   select is `not.toBeRequired()`. jest-dom's `toBeRequired` is true for `aria-required="true"`, so the new attribute
   breaks it. The intent of the test (no native `required`, so the browser does not validate) still holds. Update the
   assertion to `not.toHaveAttribute("required")`, and assert `aria-required="true"` as the new, wanted behaviour. That
   is a test fix in Bid, inside this PR, since this PR changes what Bid renders to assistive technology.
3. **Should fix: list the products affected.** Design rule 1 asks a PR that touches a shared component to list every
   product that renders it. `NativeSelect` and `TextArea` inside a lax `Field` appear in Bid web, LAX Account, LAX Shop
   and lax.art. The change is not visible, but screen readers will now say "required" on those controls. Two things
   follow:
   - Any field that is really optional but was never given `optional` will now be announced as required. The plan's
     "Account and Bid labels follow" step must audit those `Field`s. Filters that use `Field` without `optional` should be checked.
     Separately, Bid's `authorise-buyer-agent-dialog.tsx` (lines 249, 275, 302 and 320) still types "(optional)" into
     its labels. It uses Bid's own `FieldBlock`, not lax `Field`, so this PR does not change it, but it breaks the new
     `FORMS.md` rule. Put it on the "labels follow" list.
   - Say this in the PR body.
4. **Good:** the native `required` passthrough (`nativeRequired === undefined`) avoids saying "required" twice, and
   `{...props}` comes after the attribute, so a caller can still override `aria-required`.

## Owner rules and visible change

There is no visible change: attributes only. The DOM differs only by `aria-required` on selects and text areas, so
screenshots are not applicable. There is no font, colour, accent or logo change.

## Accessibility

`aria-required` is valid on `select` and `textarea`. Optional fields carry the visible "Optional" tag in the accessible
name ("Country Optional"). The PR's axe run, required and optional, is clean.

## Commands run (at `1460ac47`)

- `packages/ui`: build OK. `vitest run --maxWorkers=2 src/lax`: 39 files, 421 tests pass.
- `pnpm lint:client-boundary`: **fails** with the message in finding 1.
- `apps/web`: `vitest run --maxWorkers=2 src/components/sections/saleroom`: **1 failed**, 168 passed (finding 2).
- CI on `1460ac47`: 34 pass and 1 skipped. **3 fail:** `static-checks`, `web vitest (8/8)`, and `ci-result`.

## What to do

Fix 1 and 2. Both are small. Add the affected-products list to the PR body (3). Then this can ship.

## Fixes after review

On `feat/ui-field-required-marking`, now at `35d159fa`.

1. **Blocking, `lint:client-boundary`:** fixed by `43573a14`.
   - `fieldRequiredAttributes` moved to a plain module, `packages/ui/src/lax/field-required.ts`. It takes the
     exported `FieldContextValue` type.
   - It is no longer exported from `@auction/ui/lax`. Only `TextInput`, `TextArea` and `NativeSelect` import it.
   - `pnpm lint:client-boundary` passes.
2. **Blocking, Bid's register-to-bid test:** fixed by `43573a14`. "leaves validation to the form, not the
   browser" now asserts `not.toHaveAttribute("required")` and `aria-required="true"` on "Buying as".
3. **Should fix, the products affected:**
   - The PR body now has a table. Bid web (public and signed-in), Bid admin, LAX Admin (`shop-admin`, also through
     `StaffDialog`) and LAX Shop checkout are affected.
   - lax.art and LAX Account render no lax `NativeSelect` or `TextArea`, so they are not affected. I checked this
     in the code.
   - Audit of optional fields: I scripted a pass over every lax `Field` that wraps a `NativeSelect` or `TextArea`
     without `optional`. The real filters were Bid's dashboard filters: My bids, Purchases, Sold and payouts,
     Collection, Consignments and Notifications, 12 fields in all. Each has an "any" value. `35d159fa` gives them
     `Field optional quiet`, the kit's filter form, which draws no mark. So they are not announced as required,
     and nothing on screen changes.
   - The rest are required reasons, notes and choices. `client-message-field.tsx` (it says "Optional." in its
     description) and `authorise-buyer-agent-dialog.tsx` are listed in the body for the "labels follow" step.

Checks run:
- `packages/ui`: vitest `--maxWorkers=2` passes 96 files and 863 tests. `tsc --noEmit` and the build pass.
- `apps/web`: `tsc --noEmit` is clean. Vitest `--maxWorkers=2` passes on:
  - every test beside a component that renders these controls, plus `sections/saleroom`: 75 files, 498 tests;
  - `components/dashboard`: 53 files, 267 tests.
- I stopped a local full `apps/web` run after 158 files, with no failures, because the sandbox ran out of memory.
- `biome check` and every root `lint:*` script pass.
- There is no visible change: attributes only, and `quiet` draws no mark. So I took no new screenshots, as the
  review says.
