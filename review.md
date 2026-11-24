Verdict: SHIP

# Review of PR #1686: Shop refund and cancellation emails write £1,250.00, not £1250.00 (CSW-106)

Head reviewed: `221cc6590` (`fix/email-shop-money-format`). It is 4 commits behind `origin/main` and merges into it cleanly.

## Plan and audit match

- Plan: phase 4, group 5.2, PR 7 ("email: shared money helpers (CSW-106), and the date length once decided (CSW-99)"). Only the CSW-106 half is here. CSW-99 is owner-gated, and the PR rightly leaves it.
- CSW-106 (email part): the two `toFixed(2)` copies in `shop-refund-issued.tsx` and `shop-cancellation-confirmed.tsx` are deleted. Both templates now use one `formatGbpPence` in `packages/email/src/format-money.ts`, so £1,250 reads "£1,250.00". The row's wider half ("eight separate functions" across products) belongs to the 5.2 PR 6 kit (#1685) and its adoption PRs, not this one.
- Deviation, explained and accepted: the plan says "email copies are removed" and "emails use [the shared `formatGbp`]". `@auction/email` is a server package used by `api`, `shop-api` and `worker`. No server package depends on `@auction/ui`, the React UI kit, today. Pulling the UI kit into the worker for one `Intl.NumberFormat` call would be a worse dependency direction than one email-local helper. Two copies become one, and the output matches `@auction/ui` `formatGbp` exactly.

## Owner rules

- Money stays in integer pence (`amountPence`). The template variables and their types are unchanged.
- Copy is consistent across products and emails. Refunds and cancellations now write money the way receipts and invoices already do (to the penny, with separators). The subject lines and wording are unchanged, and only the amount's format changes.
- No colour, font, accent or logo change. The rendered emails keep their layout.
- Duplication: one email-local copy remains for the boundary reason above. See note 1 for keeping it to one formatter inside the email package.

## Non-blocking notes

1. `format-money.ts` now builds two GBP `Intl.NumberFormat`s: a cached `GBP` for pence and a new one per call in `formatMoneyMajor`. Both produce "£1,250.00". Having `formatMoneyMajor` use the cached `GBP` when the code is GBP, or having both go through one small `currencyFormat(code)`, would keep email money on a single formatter.
2. The name `formatGbpPence` is the same as `@auction/shop-portal/vm`'s `formatGbpPence`, with the same behaviour. That's fine, as they're different packages, but a one-line JSDoc pointer ("same output as `@auction/ui` `formatGbp`; kept local so email has no UI dependency") would stop a later PR from "fixing" it into a UI import.
3. Like the other money helpers, there's no integer guard (`formatGbpPence(1.5)` gives "£0.02"). The input is typed `number` from the Shop API's integer pence, so the risk is low.

## Accessibility

- The text and HTML parts both carry the amount. The preview text (the inbox snippet) also uses the formatter: "Refund of £1,250.00 for order …" and "… £1,250.00 is being refunded". There's no structural change.

## Renders (my own)

I rendered both templates with `renderEmail` from the built package on the PR head (125,000 pence), then opened them in Chromium at 375px and 1280px, light and dark. I didn't commit them.
- Refund text: "We have issued a refund of £1,250.00 for your order LAX-S-10482." Cancellation text: "…and are refunding £1,250.00 to your original payment method." The HTML preview carries the same amounts, and "£1250" appears nowhere in either email.
- The email has one light design, so the dark device theme renders it the same. There's no horizontal scroll (`scrollWidth` 375 / 1280).
- The text wraps cleanly at 375. The layout, eyebrow, rule and footer are unchanged. The logo image doesn't load from `file://`, which is expected and has nothing to do with this PR.

## Gates I ran on the PR head

- `packages/email`:
  - `vitest run --maxWorkers=2`: 263/263 pass (32 files).
  - `tsc --noEmit`: pass.
  - `build`: pass.
- `biome check packages/email/src`: clean.
- These lints pass: `lint:ui-guardrails`, `lint:client-copy`, `lint:brand-name`, `lint:deps`, `lint:client-boundary`, `lint:test-mocks`, `lint:datetime`, `lint:layers`, `lint:legal-names` and `lint:compositor`.
- No other email template formats pence by hand: `git grep` for `£${`, `/ 100` and `toFixed` in `packages/email/src` finds only the new helper.

## Conflicts with other open PRs

- No other open PR touches these five files.
- #1685 adds kit helpers in `@auction/ui`. The two don't overlap textually, and the boundary reason above explains why the email doesn't import them.
