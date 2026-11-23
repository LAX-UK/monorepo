Verdict: FIX FIRST

# Review: #1600, sign-up onboarding shows an error summary and linked inline errors

Plan: 6.2 PR 2 (CSW-6, CSW-19). The form has five fields, so it needs a summary and linked inline errors.

## What it does

- `account-onboarding-form.tsx:95-100`:
  - `noValidate` and client density are set.
  - The lax `ErrorSummary` takes focus on each failed submit (`focusKey={submitCount}`).
  - The "Error: " page title is set.
  - The first and last names use lax `Field`/`TextInput`.
  - The generic "Please check the form" banner is gone.
- Browser check (light and dark, 1280px and 375px):
  - Focus moves to the summary.
  - Each summary link points to an existing control.
  - The names and the terms checkbox have `aria-invalid="true"` and `aria-describedby` pointing at their own error.
  - Only the summary is announced.
- `checkbox-field.tsx:44-58` (CSW-19): the terms checkbox is wired to the lax `FieldError` through `aria-invalid` and `aria-describedby`. The only user of `RHFCheckboxField` is this form.
- Dropping the second `safeParse` is safe: RHF passes the resolver's parsed values to `handleSubmit`, and names are trimmed again before sending.

## Findings

1. **Blocking: the phone field's inline error is not linked, and is still its own alert.**
   - Where: `PhoneNumberField` (`apps/web/src/components/forms/phone-number-field.tsx:180`) renders its error as `<p role="alert">` with no id. `aria-describedby` on the number input only lists the hint.
   - What happens: enter "12" as the phone number and submit. The browser shows `#onboarding-phone` with `aria-invalid="true"` and `aria-describedby=null`, and two live regions: the summary, and "Enter a valid phone number for United Kingdom" again.
   - Why it matters: this is the form rule's "aria-describedby" requirement, and the exact CSW-6 symptom ("each error is announced as its own alert") for the phone field. The phone field is one of the four fields CSW-6 names.
   - Fix: give the error `id={`${numberId}-error`}` and add it to `describedBy` when shown. Drop `role="alert"` when the field sits under a summary, for example with an `announce` prop that defaults to the current behaviour for other callers. Add a test with an invalid phone number.

2. Minor: `account-onboarding-errors.ts:12` hard-codes `"onboarding-persona-individual"`. The ids are built from `SIGN_UP_PERSONA_OPTIONS` in the form (`account-onboarding-form.tsx:34-37`), so reordering the options would break the summary link silently. Derive the id from the first option.

3. Minor: `RadioCardGroup`'s error (`packages/ui/src/components/ui/radio-card-group.tsx:114`) is also `role="alert"`. The persona defaults to "individual", so this cannot fire today. Note it for 6.2 PR 8.

4. Nit (SOLID/DRY): `accountOnboardingFieldErrors` and `accountOnboardingSummaryItems` repeat `summaryItems` and `useFormErrorSummary` from `lib/forms/use-form-error-summary.ts`, only to read the nested `phone.number` error. Consider letting `summaryItems` take a path, so one helper serves every form.

## Tests

The component tests cover `novalidate`, summary focus, links, the title, `aria-invalid` and `aria-describedby` on the names and terms, one alert, and the submit payload. The phone case above is missing. `account-onboarding-errors.test.ts` is at the right unit layer.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.

## Fixes after review

Branch first merged with `origin/main` (merge `3054c075`, no conflicts). All changes are in commit `263c540d`.

- Finding 1 (blocking, phone error not linked and its own alert) -> `phone-number-field.tsx`: the error now has `id={`${numberId}-error`}` and is added to `aria-describedby` (number input and country picker) while shown. New `announceError` prop, default `true` so other callers keep `role="alert"`; the onboarding form passes `false`, so the summary is the only alert. In the browser, `#onboarding-phone` has `aria-invalid="true"`, `aria-describedby="onboarding-phone-error"`, and the page has one alert.
  - Found while checking it: with the names empty, the bad number showed inline (from the blur check) but was missing from the summary. `accountOnboardingClientFormSchema` checked the phone in an object-level `superRefine`, which zod 3 skips while any field is invalid. The check now sits on the `phone` field (same message, same `phone.number` path). The schema is only used by this form. Now the summary lists First name, Last name, phone, terms in page order.
  - Also fixed: when no `id` was passed, `aria-describedby` named `phone-hint` while the hint's id was `phone-number-hint`. Both now use `numberId`.
  - Tests: form test with an invalid phone (summary link to `#onboarding-phone`, `aria-invalid`, described by its error, one alert); form test that the phone is listed alongside the other errors; new `phone-number-field.test.tsx` (announce on by default, off with `announceError={false}`, hint + error in `aria-describedby`); validators test for the issue paths.
- Finding 2 (minor, hard-coded persona id) -> `account-onboarding-errors.ts`: new `onboardingPersonaOptionId(value)`, used for the card ids in the form and for the summary link, which is derived from the first `SIGN_UP_PERSONA_OPTIONS` entry.
- Finding 3 (`RadioCardGroup` alert) -> not changed; left for 6.2 PR 8 as noted.
- Finding 4 (nit, generalise `summaryItems` with a path) -> not changed; it touches the shared helper used by other forms and is a refactor beyond this fix.

Checks after the fix (branch merged with main): `apps/web` `tsc --noEmit` passes, `pnpm lint` passes, `vitest run --maxWorkers=2` 1566 files, 10,493 passed (10 skipped), `next build` passes. `packages/validators` lint, build and tests (707) pass. `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:datetime`, `lint:test-mocks`, `lint:deps` pass; `biome check .` has no errors (3 warnings already on main). Playwright (throwaway route, not committed): onboarding form in `AuthLayout chrome="task"`, empty names, phone "12", submit, at 1280px and 375px in light and dark: focus on the summary, four summary links all resolving, one alert, no horizontal scroll.

## Final recheck

Verdict: SHIP

Rechecked head `263c540d` (fixes on merge `3054c075`). The branch still merges cleanly with current `origin/main`
(`3aa764b6`). The PR branch was not changed.

- **Plan rule (6.2):** the form has five fields (first name, last name, persona, phone, terms), so it needs a summary
  plus inline errors. That is what it does. `account-onboarding-form.tsx` has `noValidate`, the lax `ErrorSummary`
  (focus once per failed submit via `focusKey={submitCount}`), lax `Field` inline errors and the "Error: " title. No
  one-field form is involved.
- **Finding 1 (blocking): fixed.** `apps/web/src/components/forms/phone-number-field.tsx`: the error `<p>` has
  `id={`${numberId}-error`}` (`:192`, `:222`), `describedBy` adds it while an error shows, and `role` is only `alert`
  when `announceError` is true (default `true`, so other callers keep their behaviour). The onboarding form passes
  `announceError={false}`, which leaves the summary as the only live region. Tests:
  `account-onboarding-form.test.tsx:85` (invalid phone: summary link to `#onboarding-phone`, `aria-invalid`, described
  by its error, one alert), `:103` (the phone is listed while other fields are also invalid), and
  `phone-number-field.test.tsx:8,24`.
  - The related schema change (`packages/validators/src/account-onboarding.ts`) moves the phone check from an
    object-level `superRefine` to the `phone` field, with path `phone.number` (`r.path.slice(1)` under the field). This
    schema is only used by this form; `accountOnboardingBodySchema` (API) is unchanged. Validators tests: 707 pass.
- **Finding 2 (minor): fixed.** `onboardingPersonaOptionId()` builds both the card ids and the summary link from
  `SIGN_UP_PERSONA_OPTIONS[0]`.
- Findings 3 (`RadioCardGroup` alert, cannot fire because the persona defaults) and 4 (nit, generalise
  `summaryItems`) are left as recorded. Neither blocks.

Checks run on the PR head: `packages/validators` build plus vitest (67 files, 707 pass). `apps/web`: `tsc --noEmit`
pass; `pnpm lint` pass; `vitest run --maxWorkers=3`: 1566 files, 10,493 passed, 10 skipped, 0 failed; `next build`
pass.
