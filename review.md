Verdict: SHIP

# Review: #1601, organisation details names each missing field

Plan: 6.2 PR 3 (CSW-7): `noValidate`, autocomplete and "Optional" tags, on lax `Field` with `ErrorSummary`. This PR closes CSW-7.

## What it does

- `org-details-step-client.tsx:221-326`:
  - `noValidate` is set.
  - The summary takes focus on each failed submit (`failedSubmits`).
  - The page title gets "Error: ".
  - Every field is on lax `Field`/`TextInput`/`NativeSelect`, so the Radix select is gone and controls are one height. The browser check measured all 9 controls at the same height in each viewport.
  - Line 2, County, Legal name and VAT are marked "Optional" through `Field optional`. The "(optional)" label text is gone.
  - Address autocomplete tokens are added (`address-line1`, `address-level2`, `postal-code`, `country-name`, `organization`).
- `lib/legal-entity/org-details-input.ts`: validation and messages are a pure module, with copy from `errorCopy`.
- Browser check, empty submit:
  - Four summary links, each to an existing control.
  - Each field has `aria-invalid` and `aria-describedby` pointing at its own message.
  - Only the summary has `role="alert"`.
  - Correct in light and dark at 1280px and 375px.

## Findings

No blocking findings.

- Minor: `ORG_DETAILS_ERRORS.displayNameTaken` (`org-details-input.ts:20`) reads "That name is already in use. Choose a different one", with no final full stop. The other messages come from `errorCopy`, so check that this one matches house style.
- Minor: if a saved `initialAddress.country` is not in `COUNTRY_OPTIONS`, the native select shows the first option while state keeps the saved value. The Radix select did the same before, so this is not a regression.
- Nit: the live "Name is taken" line (`:241-253`) and the "already in use" field error can show together. It reads fine, but the field error alone would do.

## Tests

`org-details-input.test.ts` is a unit test, and the component test covers `novalidate`, the Optional marks, autocomplete, the summary and its links. Both are at the right layers.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
