Verdict: SHIP

# Review: PR #1612, `formatStaffMoneyRange`, one status-to-tone map and `formatStaffRoles` (plan group 1.6 PR 1)

Reviewed head `5dcae5be` (`fix/staff-ui-formats-tones-roles`) against `origin/main` `0025b9df`, which is also its base.
Independent review: every check below was rerun in a clean worktree. Nothing on the PR branch was changed.

## Scope against the plan

- Plan 1.6 PR 1 reads: "staff-ui: `formatStaffMoneyRange`, a shared status-to-tone map for payment, refund and publishing
  states, and `formatStaffRoles`. No visible change." The PR adds exactly those three things to `@auction/staff-ui`, plus
  their tests and docs (README; staff design standard NAV-8 Kit, TBL-13 Kit and CRF-7).
- Audit rows, kit parts only: STF-50 (range), STF-51 (one map, draft always neutral) and STF-39 (`formatStaffRoles`,
  which the plan places in 1.6 PR 1 even though the row closes in group 1.8). The body names the app halves (1.6 PRs 5
  to 7 and 1.8 PR 4) and leaves them alone.
- Money stays in integer minor units. `formatStaffMoney` was split into two private helpers and its output is unchanged:
  its existing tests pass untouched, and `−£20.00` still uses a true minus. There are no dates in this change, so
  `@auction/datetime` does not apply.
- No new component and no new visual design. The captures use the existing `StatusBadge` and `KeyValueList`.

## Checks run

| Check | Result |
| --- | --- |
| `packages/staff-ui` `vitest run --maxWorkers=2` | 89 files, 750 tests passed |
| `packages/staff-ui` `biome check .` | clean (3 warnings, all in the untouched `changes-table.contrast.test.ts`, also on `main`) |
| `packages/staff-ui` `tsc --noEmit` and `build` | pass |
| `apps/web` and `apps/shop-admin` `tsc --noEmit` | pass |
| `apps/shop-admin` `vitest run --maxWorkers=2` | 182 files, 1985 tests passed |
| `apps/web` admin `vitest run --maxWorkers=2 src/components/admin src/app/admin src/lib/admin` | 448 files, 3267 tests passed |
| `lint:ui-guardrails`, `lint:staff-legacy-shell`, `lint:staff-list-template`, `lint:staff-route-composition`, `lint:datetime`, `lint:brand-name`, `lint:legal-names`, `lint:deps`, `lint:test-mocks` | all pass |
| Merges cleanly with #1610 (both edit `staff-ui/src/index.ts`, README and the standard) | clean (`git merge-tree`) |
| GitHub CI on the head | required checks green, `ci-result` success (`browser-gates` was still running at the last look) |

## Screenshots (taken for this review)

A throwaway preview bundled the kit source with the LAX Admin token stack and the self-hosted Outfit and Montserrat.
Playwright, Chromium, light and dark, 1280px and 375px. It showed every state in `STAFF_STATUS_TONES` as a `StatusBadge`
with `staffStatusTone(...)`, and a `KeyValueList` of `formatStaffMoneyRange` and `formatStaffRoles` output.

- No console errors and no horizontal scroll. Badges wrap at 375px, and in dark mode each tone keeps its cue (ring, dot,
  ✓, !).
- Values render as "£2,000.00 – £3,000.00", "€1,000.00 – €2,000.00 EUR", "£1,500.00", "−£20.00 – £10.00", "Cataloguer and
  Fulfilment", "Finance, Sales and Support" and "Admin". They match the PR body.

## Findings

1. **No blocking findings.** Three pure, well-tested additions with no adopters yet, so existing screens cannot change.
   The map's keys cover every Bid `PaymentStatus` (`pending`, `authorized`, `captured`, `refunded`,
   `requires_manual_review`, `cancelled`) and every LAX order state (`pending_payment`, `paid`, `partially_refunded`,
   `refunded`, `payment_failed`, `cancelled`, `expired`) and refund state (`pending`, `succeeded`, `failed`, `cancelled`),
   so adopting it in 1.6 PR 6 needs no new keys.
2. **Decide before 1.6 PR 6: a completed refund loses its "done" cue.** `refund.succeeded` and `refunded` are `neutral`.
   On `StatusBadge`, neutral draws the hollow ring, which CRF-7's shape table defines as "Not started or draft". So a
   finished refund row ("Refunded") looks the same as "Draft" and "Cancelled". LAX shows it with a ✓ today. It's
   defensible: the text alone is enough under CRF-7, it matches Bid's current "Refunded", and the plan accepts that
   "'Refunded' … change[s] colour in places". But the PR also writes the choice into the standard ("draft, refunded and
   cancelled are neutral"). Before 1.6 PR 6 makes it visible, either confirm it with design, or let the shared map carry a
   `shape` (for example `check` for a settled refund), as the LAX map already does for `artwork.live`.
3. **Cover the "Cancelled" event case from STF-51 on purpose, not by fallback.** STF-51 also cites Bid events: "Cancelled
   is red in Bid payments and events". Bid's `onsiteEvent` family (`draft`, `published`, `closed`, `cancelled`) and
   `sale.cancelled` (`apps/web/src/lib/admin/staff-kit-status.ts:41,72`) are still `danger`. The `publishing` family has
   no `cancelled` or `closed` key. If 1.6 PR 6 maps events through `publishing`, they turn neutral only through the
   unknown-state fallback. Suggest adding `cancelled: "neutral"` and `closed: "neutral"` to `publishing` here, or saying
   in 1.6 PR 6 which family events use.
4. **Keys no app uses (YAGNI, minor).** `payment.requires_action` and `payment.disputed` don't appear in `apps/web`,
   `apps/shop-admin` or `packages/types`. Bid disputes are their own domain. They're harmless, since unknown states fall
   back to neutral anyway, but they make the map look broader than the apps it serves. Drop them, or add them when a
   state exists.
5. **`publishing.live` is `success`, while Bid uses the `live` tone for live sales.** That's correct for LAX artworks
   (`artwork.live`). But a Bid adopter that routes `sale.active` or the saleroom "Live" through `publishing` would lose
   the pulsing live badge. A one-line JSDoc note ("Bid's live sale keeps its own `live` tone; this is 'on sale', not 'in
   the room'") would prevent that.
6. **Nothing checks for integer pence (pre-existing pattern).** `formatStaffMoneyRange(199.5, 300)` quietly rounds,
   like `formatStaffMoney`. The plan's money rule is integer pence. A dev-only `Number.isSafeInteger` assertion in the
   shared `signedAmount` helper would catch a pounds-for-pence mistake in both functions at once. Optional, could go in
   1.6 PR 5 ("one pence rule").
7. **Clean code.** `signedAmount` and `withCurrencyCode` stay private and are reused, so the range and the single amount
   can't drift apart. `staffStatusTone` uses `Object.hasOwn`, and the test with `toString` proves it. The map is typed
   with `satisfies … StatusBadgeTone`, so a bad tone fails at compile time. `formatStaffRoles` trims, removes repeats and
   keeps the app's order. Suggestion only: a type-level test (`satisfies Record<PaymentStatus, unknown>` against
   `@auction/types`) would warn when Bid adds a payment state the shared map doesn't know. `staff-ui` doesn't depend on
   `@auction/types` today, so this could live in Bid's adoption PR instead.
