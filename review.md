Verdict: SHIP

# Review: #1602, "Request limit increase" is a form with an inline error

Plan: 6.2 PR 4 (CSW-11). This is a one-field form, so it should have an inline error only and no summary. This PR closes CSW-11.

## What it does

- `limit-increase-form.tsx` is a real `<form noValidate>`, so Enter submits it.
- It uses lax `Field` with `announce` and `TextInput` with `inputMode="decimal"`.
- On failure, focus returns to the input and the error shows under it. There is no summary and no toast.
- Browser check: `aria-invalid="true"`, and `aria-describedby` points to "Enter the new authorised maximum", in light and dark at both widths.
- Money:
  - `lib/telephone/limit-increase-input.ts` parses with the shared `parsePoundsToPence`, so commas, a leading "£" and more than 2 decimals are handled and `parseFloat` is gone (part of CSW-12).
  - Pence stay whole integers until the API call (`telephone-bid-detail-content.tsx:90`, `pence / 100`).
  - The current maximum is shown with `formatMoney` in GBP.
- "authorized" is now "authorised".

## Findings

No blocking findings.

- Minor: the new rule "must be above the current maximum" (`limit-increase-input.ts:33-35`) goes beyond the audit row. It makes sense for an increase, but confirm the API agrees, so the client never blocks a request the desk would accept.
- Nit: `onLimitIncrease` wraps `startTransition` in a Promise (`telephone-bid-detail-content.tsx:88-102`). If `requestTelephoneBookingLimitIncrease` throws, the promise never settles. That behaviour is the same as before, but a `try/finally` that resolves `false` would be safer.
- Nit: the button now sits under the field, not beside it. The change is local, and fine at 375px.

## Tests

There are unit tests for parsing and validation and component tests for the form and its wiring into the page. Both are at the right layers.

## Checks run

Run on all twelve PRs merged together on `origin/main` (5af55edf). The twelve PRs touch no file in common and merge cleanly in any order.

- `apps/web`: `tsc --noEmit` passes, `pnpm lint` passes (includes the new colour-utility check), `vitest run --maxWorkers=2`: 1579 files, 10,548 tests pass (10 skipped), `next build`: passes (`/manifest.webmanifest` and `/collection/export/unavailable` are in the route table).
- Repo lints `lint:legal-names`, `lint:brand-name`, `lint:client-copy`, `lint:web-guardrails`, `lint:datetime`, `lint:test-mocks`, `lint:deps` and `biome check` all pass.
- This PR's own changed tests also pass on its own branch, without the other PRs.
- Browser check: a throwaway review route (not committed) renders the changed components in Bid's real stylesheet. Screenshots were taken with Playwright at 1280px and 375px, in light and dark, before and after submit. No horizontal scroll at 375px.
