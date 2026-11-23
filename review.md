Verdict: SHIP

# Review of PR #1651: one lax MoneyInput and a shared parsePounds (CSW-12, kit part)

- PR: https://github.com/LAX-UK/monorepo/pull/1651, head `4389f4ab`, base `8b8c310a` (1 commit, 9 files, +222/-64)
- Plan: `docs/design/ux-audit-2026-11-18/phase-4-fix-plan.md` §6.3 "Money input" (lines 815-826), PR 1: "`@auction/ui/lax`: the money input variant and a shared `parsePounds`."
- Audit: `docs/design/ux-audit-2026-11-18/components-states-words.md:24` (CSW-12) and `:25` (CSW-13). Re-check note at `phase-4-fix-plan.md:74`.
- Reviewed independently. I ran everything below locally in a separate worktree. I did not change the PR branch.

## Summary

The PR does what plan PR 1 asks for. It does not build a new parser. It moves the strict staff-ui amount field (`parsePoundsToPence` + `MoneyInput`) into `@auction/ui/lax`, and staff-ui now wraps it. `parsePounds` moves from Bid's `authorisation-draft.ts` into `@auction/ui/lib/money`, so there is one parser instead of a copy. The PR says "CSW-12 (kit part)" and the kit side of CSW-13. It does not claim to close either row. The Bid `Number.parseFloat` sites named in the audit are untouched, as expected for PR 2: `onsite-participation-forms.tsx:301` and `sale-telephone-booking-panel.tsx:80`.

The parser passed every case I threw at it: 52 table cases and 1.4M property checks, all exact with no float rounding. All gates are green locally and in CI. I found no blocking issues.

## Findings

### Blocking

None.

### Non-blocking

1. **The planned placeholder doubles the "£"** (`packages/ui/src/lax/money-input.tsx:47-50`). With the leading "£", the plan's placeholder "e.g. £5,000" (plan §6.3, CSW-13) renders as "£ e.g. £5,000". You can see it in the screenshots below. The PR body raises this itself. This is a plan-wording decision for PR 3 (CSW-13), so the owner should pick "e.g. 5,000" or keep the plan text on purpose. The kit sets no default placeholder, which is right.
2. **`parsePounds` returns float pounds** (`packages/ui/src/lib/money.ts:30-34`, `pence / 100`). That is fine for today's callers, which send pounds and compare against `BUYER_AGENT_BID_LIMIT_MAX`. I checked that `Math.round(parsePounds(x) * 100)` gets the exact pence back for every value I generated. PR 2 should still wire Bid's onsite, telephone and register-to-bid fields through `MoneyInput` / `parsePoundsToPence` (whole pence) rather than `parsePounds`, so no new pounds-as-float path appears.
3. **A second, different `parsePounds` still exists**: `apps/art/src/lib/catalogue/artwork-catalogue-draft.ts:47` (private, floors to whole pounds, returns `null` for invalid). Its meaning differs from the new shared export of the same name. It is not a duplicate of the moved function, but it invites confusion. A later rename, e.g. `parseWholePounds`, would help. It is out of this PR's scope.
4. **The shim re-export** (`apps/web/src/lib/buyer-agents/authorisation-draft.ts:44`, `export { parsePounds }`). It keeps the two callers (`organisation-limit-dialog.tsx`, the authorisation draft itself) and the existing `authorisation-draft.test.ts` unchanged, which is reasonable. Importing `@auction/ui/lib/money` directly in `organisation-limit-dialog.tsx` would drop the indirection. This is a nit.
5. **There are no property tests in the PR.** `money.test.ts` and `money-input.test.tsx` are good table tests: "5,000", "£5,000", "2,500.50", "1,00", "-5", "12.345", "5 000", empty, unreadable. Since this parser is the fix for a money bug, a small generated round-trip test would lock it down cheaply. Examples: random pence → `formatPenceAsPounds` → parse, and with or without commas and "£". The script I used is below. `fast-check` is not in the repo, and a seeded loop is enough.
6. **Leading zeros are accepted.** "007" reads as £7 and "05,000" as £5,000, because the regex allows `\d{1,3}` with a leading zero. This is harmless (no different amount is produced) and is noted only for completeness.
7. **Field text is 14px on phones** (`text-lax-14`, measured 14px at 375px). iOS zooms in on focus below 16px. This is CSW-1, already tracked in #1648 as the PR says, and the same as every other `TextInput`.
8. **Nit: export map order.** In `packages/ui/package.json:538`, `"./lax/money-input"` sits between `"./lax/menu"` and `"./lax/meter"`. Alphabetical order would put it after `meter`.
9. **Staff side: no visual change, one a11y improvement.** I checked that `cn("text-lax-muted", "text-staff-muted")` resolves to `"text-staff-muted"` only, so the staff "£" colour is unchanged. The staff "£" is now `aria-hidden`, where before it was read out, so this is a small improvement for LAX Admin and shop-admin. Staff tests: 829/829 unchanged and passing.

### Accessibility checks (measured in Chromium)

| Check | Result |
|---|---|
| `inputmode="decimal"`, `type="text"` | yes |
| Label association via `Field` | name "Maximum bid (…)" in the aria snapshot |
| Error linked | `aria-invalid="true"`, `aria-describedby="…-description …-error"` |
| "£" read twice or as garbage | no. The kit "£" is `aria-hidden` and missing from the aria tree. A plain `TextInput` with a leading "£" does expose it ("£" shows in the tree), so the kit is better. |
| Placeholder | passed through: "e.g. £5,000" (see finding 1) |
| 44px target, client density at 375px | 44px (same as `TextInput`); 36px at 1280 with a mouse, as designed |
| Focus ring | `has-[:focus-visible]` outline, solid, fg colour, light and dark |
| Fonts | computed `Outfit, Montserrat, …`. No other family is introduced. |
| Tabular figures | `font-variant-numeric: tabular-nums` |
| axe (PR's own test, WCAG 2.2 AA tags) | 0 violations |

## Parser tests I ran

Script: a scratch `parser-probe.ts` outside the PR branch, run with `tsx` against `packages/ui/src/lib/money.ts` at the PR head. Columns: the input, the result I expected from `parsePoundsToPence`, the actual result (pence or reason), and `parsePounds`.

| Input | Expected | `parsePoundsToPence` | `parsePounds` | |
|---|---|---|---|---|
| `"5,000"` | 500000 | 500000 | 5000 | pass |
| `"1,234,567.89"` | 123456789 | 123456789 | 1234567.89 | pass |
| `"£5,000"` | 500000 | 500000 | 5000 | pass |
| `"£ 5,000"` | 500000 | 500000 | 5000 | pass |
| `" £5,000 "` | 500000 | 500000 | 5000 | pass |
| `"0.29"` | 29 | 29 | 0.29 | pass |
| `"19.99"` | 1999 | 1999 | 19.99 | pass |
| `"4.35"` | 435 | 435 | 4.35 | pass |
| `"1234567.89"` | 123456789 | 123456789 | 1234567.89 | pass |
| `"1.10"` | 110 | 110 | 1.1 | pass |
| `"1.005"` | too_precise | too_precise | NaN | pass |
| `"1.500"` | too_precise | too_precise | NaN | pass |
| `"5,00"` | invalid | invalid | NaN | pass |
| `"1,,000"` | invalid | invalid | NaN | pass |
| `"1,0000"` | invalid | invalid | NaN | pass |
| `",500"` / `"5,000,"` | invalid | invalid | NaN | pass |
| `""` / `"   "` / `"£"` | empty | empty | null | pass |
| `".5"` | 50 | 50 | 0.5 | pass |
| `"5."` | 500 | 500 | 5 | pass |
| `"."` | invalid | invalid | NaN | pass |
| `"1e3"` / `"Infinity"` / `"NaN"` / `"0x10"` | invalid | invalid | NaN | pass |
| `"-5"` / `"−5"` (U+2212) / `"£-5"` / `"+5"` | invalid | invalid | NaN | pass |
| `"5 000"` / `"5 000"` (inner NBSP) / `"5\t000"` | invalid | invalid | NaN | pass |
| `" 5,000 "` (outer NBSP) / `"\n5\n"` | 500000 / 500 | 500000 / 500 | 5000 / 5 | pass |
| `"£ 5"` | 500 | 500 | 5 | pass |
| `"5£"` / `"££5"` / `"GBP 5"` | invalid | invalid | NaN | pass |
| `"5.000,00"` / `"5'000"` / `"5_000"` / `"１２"` (full-width) | invalid | invalid | NaN | pass |
| `"5,000.5"` | 500050 | 500050 | 5000.5 | pass |
| `"0"` / `"0.00"` | 0 | 0 | 0 | pass (callers reject ≤ 0) |
| `"007"` / `"05,000"` | 700 / 500000 | 700 / 500000 | 7 / 5000 | pass (finding 6) |
| `"90071992547409.91"` (= MAX_SAFE_INTEGER pence) | 9007199254740991 | 9007199254740991 | 90071992547409.9 | pass |
| `"90071992547409.92"` | invalid | invalid | NaN | pass |
| `"99999999999999999999"` | invalid | invalid | NaN | pass |

Result: **52/52 table cases pass.**

Property run: 200,000 seeded random pence values, magnitudes from 10^0 to 10^15, below `MAX_SAFE_INTEGER`. Each value was written six ways: plain `w.ff`, comma-grouped, `£`+grouped, `" £ w.ff "`, `£`+grouped without zero pence, and with a trailing zero dropped. Then `formatPenceAsPounds(pence)` was parsed back. That is **1,400,000 checks, with 0 `parsePoundsToPence` mismatches and 0 `Math.round(parsePounds(x)*100)` mismatches.**

The arithmetic is exact by construction. `Number(whole) * 100 + Number(fraction)` works on integer strings, and `Number.isSafeInteger` guards the result. There is no `parseFloat(x) * 100`. For contrast, the float approach gives `0.29*100 = 28.999999999999996`, `1.005*100 = 100.49999999999999` and `4.35*100 = 434.99999999999994`.

## Gates (run locally on the PR head)

| Gate | Result |
|---|---|
| `packages/ui` vitest (`--maxWorkers=2`, whole package) | 96 files, **880/880** pass |
| `packages/ui` new tests (money-input, money, input) | 3 files, 46/46 pass |
| `packages/staff-ui` vitest (whole package) | 97 files, **829/829** pass |
| `apps/web` vitest `src/lib/buyer-agents src/components/organisation-team src/components/admin/forms` | 7 files, 55/55 pass |
| `tsc --noEmit` ui / staff-ui / apps/web / apps/shop-admin | 0 errors each (shop-admin also uses the staff `MoneyInput`) |
| `turbo build --filter=@auction/staff-ui...` | 5/5 tasks ok |
| `turbo build --filter=@auction/web` (incl. Next build) | 35/35 tasks ok, 8m56s |
| `biome check` on the 9 changed files | clean |
| `lint:ui-guardrails`, `lint:brand-name`, `lint:client-copy`, `lint:compositor`, `lint:bid-public-kit`, `lint:web-guardrails`, `lint:web-barrel-imports`, `lint:staff-legacy-shell`, `lint:legal-names`, `lint:deps`, `lint:client-boundary`, `lint:test-mocks`, `lint:layers` | all exit 0 |
| `git merge-tree` vs `origin/main` (`1edf444b`, 4 commits ahead of base) | clean, no conflicts |
| CI on `4389f4ab` | 38 check runs: 37 success, 1 skipped (`shop-v1-phase-smoke`), 0 failing |

## Screenshots

`review-shots/`. The real kit `MoneyInput`, `TextInput`, `Field` and staff-ui wrapper from the PR source are bundled with esbuild and client-rendered in Chromium (Playwright). The CSS is Bid web's real `globals.css`, compiled through `@tailwindcss/postcss`. Self-hosted Outfit and Montserrat come from `packages/branding/fonts`. The wrapper carries `data-lax-density="client"`. Dark mode uses the `.dark` class. In each shot the "filled" field has keyboard focus, to show the focus ring.

- `review-shots/money-input-light-375.png`, `review-shots/money-input-dark-375.png`: phone width. Fields are 44px and match `TextInput` exactly.
- `review-shots/money-input-light-1280.png`, `review-shots/money-input-dark-1280.png`: desktop. Fields are 36px.

What they show:
- The states (empty with placeholder, filled, error with hint, disabled) use the same box, border, radius, error red and disabled fill as `TextInput`.
- The "£" is muted, and the "£ e.g. £5,000" doubling (finding 1) is visible.
- Typing "5,000" keeps "5,000" while focused and becomes "5,000.00" on blur, as checked in the browser.
- No console errors.

Harness caveat: the last row (staff wrapper) shows no accessible name in my harness. That is only because the harness loads the staff wrapper's `@auction/ui/lax` from `dist` while `Field` comes from `src`, which gives two React contexts. In the apps both resolve to the same module. The staff-ui `MoneyInput` tests, which label through `Field`, pass.

## Not verified

- No product page uses the kit `MoneyInput` yet (that is PR 2), so I have no before/after of a real Bid page. In apps, the visible change is nil until PR 2 adopts it.
- I did not test with a real screen reader. The "£ not announced" claim rests on `aria-hidden` and Chromium's accessibility tree.
- I did not test on a real phone, so the decimal keypad is checked by the attribute only.
- I did not run the full `apps/web` and `apps/shop-admin` vitest suites locally. CI ran web vitest (8/8 shards) and it passed.
