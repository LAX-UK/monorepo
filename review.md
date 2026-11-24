Verdict: SHIP

# Review of PR #1674: Bid onsite and telephone amounts on the kit MoneyInput (CSW-12)

Reviewed head: branch `fix/web-money-input`, against `origin/main` at `d2b232569`.

## Plan and audit match

- This is plan 6.3, PR 2, "Bid web: onsite, telephone booking and register to bid on the money input (CSW-12)". It fixes the broken row at both named sites, `onsite-participation-forms.tsx` and `sale-telephone-booking-panel.tsx`. `Number.parseFloat` is gone from both. Parsing now goes through the kit's `parsePoundsToPence` via the lax `MoneyInput`, from 6.3 PR 1, which is on `main`.
- **Deviation:** register to bid isn't moved. The reason holds up. It already parses with `parsePoundsToPence`, so it isn't broken, and its currency is a prop that can be non-GBP, while the kit input always shows "£". Moving it now would put "£" on a non-GBP sale. Please track this as a named follow-up, a currency-aware prefix in the kit, so 6.3 PR 2 isn't recorded as fully done.
- **Money in integer pence:** the form holds whole pence (`z.number().int().positive()`). It converts to pounds only at the API boundary (`penceToPounds`), because the booking API takes major units and its body is unchanged. The absentee email writes `formatGbp(pence)`. This follows the owner's rule.
- **Duplication removed:** the two copies of the telephone booking schema and the hand-rolled "Enter a valid amount" check are now one schema in `lib/telephone/telephone-booking-form.ts`. The error copy says what to do ("Enter the authorised maximum as an amount, like £5,000, or leave it blank").
- **The kit allowlist shrinks:** the sale card no longer uses shadcn `Input`.

## Correctness

- **Controlled-input round trip.** For unparseable text the form stores `NaN`. The field passes `null` to `MoneyInput` and maps `NaN` to `null`. `MoneyInput` has already set `lastEmitted` to `null`, so its effect doesn't wipe the typed text: what you typed stays on screen with the error, as the PR says. After a successful submit, `form.reset()` goes from pence to `null` and the field clears.
- `NaN` fails `z.number` with `invalid_type_error`, so it shows the "as an amount" message. An empty field is `null`: optional for telephone, and "Enter your maximum hammer bid" for absentee bids. £0 shows the "above £0" message. Unit tests cover all three.
- **Lockfile:** the only change is `axe-core` 4.11.4 for `apps/web`, the same pin as Account and `@auction/ui`.

## Checks run (on the PR head, after `pnpm install --frozen-lockfile`)

- `apps/web`: `vitest run --maxWorkers=2` on `components/marketing`, `components/sections`, `lib/forms`, `lib/telephone` and `lib/onsite`: 136 files; 680 tests pass and 10 are skipped (pre-existing skips).
- `tsc --noEmit`: pass. `next build`: pass. `@auction/ui` `build`: pass.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:test-mocks`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:deps`, `lint:layers`, `lint:datetime`, `lint:compositor`: all pass.

## Screenshots (independent)

I rendered the kit `MoneyInput` (filled, empty, and in the error state with the PR's message) next to a shadcn `Input`, with Bid web's `globals.css` compiled with Tailwind 4 plus the self-hosted Outfit and Montserrat. I shot them in Chromium at 1280px and 375px, light and dark. The screenshots aren't committed.

- The muted leading £ shows. Values tidy to "5,000.00". The error border and message are correct in both themes. At desktop size the field height matches the shadcn field, 36px.
- There's no horizontal overflow at 375px (0px). The fonts are Outfit and Montserrat only, and there's no accent change.
- With the placeholder kept as "e.g. £5,000", the empty field reads "£  e.g. £5,000", with two £ signs. The PR leaves placeholders to CSW-13 (6.3 PR 3), and the plan currently names that placeholder. Please make sure 6.3 PR 3 drops the "£" from placeholders next to the prefix, or uses "e.g. 5,000", so the doubled £ doesn't last long.
- I didn't shoot the real lot page form, which sits behind `TelephoneParticipationGate`. That's the same limit the PR states.

## Non-blocking notes

- `penceToPounds` returns a float (`500050 / 100 = 5000.5`). That's fine for the existing API contract. If the booking API ever takes minor units, drop this conversion instead of adding rounding.
- `apps/web` already has local pounds and pence converters: `staff-form-fields.tsx` has `penceToPoundsString`, and the delivery quote uses `minorUnitsToMoneyString`. `lib/forms/money-field.ts` is a reasonable home for client forms. A later cleanup could point the staff helpers at it.

## Overlap with open PRs (#1657 to #1669)

- **#1667** edits `fieldClass` in `onsite-participation-forms.tsx`. **#1661** and **#1667** add the same `axe-core` line to `apps/web/package.json` and the lockfile. `git merge-tree` shows #1674 with #1667, with #1661, and with all three together all merge cleanly, because the additions are identical.
- After #1667, `fieldClass` still styles the other fields in that file. The `MoneyInput` fields no longer take it, so they use the kit's 16px phone text, which is #1667's goal.
