# Home header, lot card and formatters: what was measured

This pull request pins the formatter output and leaves the Home code as it is. Every swap the plan
section "Home header, lot card, quick look and formatters on the kit" lists was tried or checked
against the rules for client pages; none could go in without moving Home's start-up JavaScript or
changing something visible, so none did. No before/after screenshots are attached: the branch
changes no rendered page, so a pair would be byte-identical and prove nothing. The local backing
stack for `scripts/real-page-shots.mjs` (Docker, API, auth app) is not available in this
environment either.

## Home start-up JavaScript

`scripts/route-js-size-report.mjs` after `pnpm turbo run build --filter=@auction/web` with the CI
size-build settings, in the same checkout path, lax bid Home (`/(marketing)/(home)/page`), gzip bytes.
Base is `origin/main` (`7795d89a`).

| Build | Home start-up scripts | Change |
|---|--:|--:|
| main | 407,647 | |
| this branch (tests and docs only) | 407,647 | 0 (all 118 routes identical) |
| tried: `formatMoney` in `lib/ui/format.ts` on `formatMajorMoney` | 407,720 | +73 (other routes -1,382 to +1,502) |
| tried: `rounded-[4px]`/`rounded-[6px]` on `rounded-lax-badge`/`-control` in `overlay-tone-classes.ts` and `account-tile.tsx` | 407,651 | +4 |
| tried: the same in `account-tile.tsx` alone (a Home lazy chunk) | 407,648 | +1 |

The last two have no visible change (the tokens are 4 px and 6 px in `lax-system.css`); they are out
only because Home grows by bytes. The class swap in `overlay-tone-classes.ts` is a client file in
Home's bundle and cannot be paid for: the formatter swap that would pay for it grows Home instead.

## Tests added

- `lib/ui/format-money-snapshot.test.ts`: the text `formatMoney` returns for numbers and decimal
  strings, half-penny floats (2.675, 1.005, 0.005, 1.115, 10.075, 8.345), negatives, zero, a large
  value, missing values, GBP, USD, EUR and JPY, and lower-case and malformed currency codes.
- `lib/money/currency-snapshot.test.ts`: the same for `formatWholeMoney`, the estimate ranges,
  `formatDeduction` and `formatHangMoney`, which also records the hyphen minus those two print for a
  whole negative amount.

Both pass on `main` unchanged, so they are a safety net for a later swap.

## Not done

The approved move of the "Scheduled" status badge to a neutral ring in `resolver.ts` is not made:
it is a visible change that needs before/after shots, and they could not be taken here.
