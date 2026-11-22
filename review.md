Verdict: SHIP

# Review: #1603, register to bid shows an error summary and inline errors

Plan: 6.2 PR 1 (CSW-8): `noValidate`, `error` passed to `Field`, an `ErrorSummary` (2 fields), and the limit validated and reported. This PR closes CSW-8.

## What it does

- `saleroom-register-to-bid.tsx`:
  - `noValidate` is set, and `required` is gone from the select.
  - Both fields pass `error`.
  - The `ErrorSummary` takes focus on each failed submit.
  - The page title gets "Error: ".
  - Server failures keep the Notice.
- `lib/saleroom/agent-registration-input.ts` validates the bid limit with `parsePoundsToPence`. It is reported, not silently dropped, and stays whole pence until `bidLimitForApi`.
- `type="number"` becomes `inputMode="decimal"`.
- Browser check:
  - Focus moves to the summary.
  - The link points to `#register-entity-sale-1`, which exists.
  - The select has `aria-invalid` and `aria-describedby` pointing at its error.
  - Only one alert.
  - Correct in light and dark at both widths.
- `BID_LIMIT_FIELD_LABEL` drops "(optional)" because `Field optional` shows the mark. This form is its only user.

## Findings

No blocking findings.

- Nit (DRY): `registrationSummary` (`:153-161`) repeats `summaryItems` from `lib/forms/use-form-error-summary.ts`, which accepts any error record and an id map.
- Nit: the PR has two commits (summary, then title). Squash on merge.

## Tests

`agent-registration-input.test.ts` is a unit test, and the component tests cover the summary, focus, title and payload. Both are at the right layers.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
