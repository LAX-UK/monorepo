Verdict: FIX FIRST

# Review of #1660: datetime, one formatRelative, relative only within 24 hours (CSW-101 kit)

Head reviewed: `01e20f3c` (one commit on top of `origin/main`).

## Plan and audit match

- Plan 5.2, PR 3: "`@auction/datetime`: one date-only and one relative formatter, with the product wrappers removed
  (CSW-95, CSW-101)". This PR is the **kit half only**. It adds `formatRelative` and removes no wrappers. The commit says
  so ("CSW-101 kit", "Product wrappers move onto these one app at a time"). Splitting is reasonable, but:
  - it closes no audit row by itself;
  - CSW-95 (date-only) is only covered by pointing at the existing `formatDate`;
  - the CSW-101 parts that are not kit work stay open: the saleroom `Math.abs` in `mappers.ts:55-66` and the stale
    "Preview opens" label.

  The PR body should list the adoption PRs that follow, and must not mark CSW-101 or CSW-95 closed.
- The rule CSW-101 asks for is "one `formatRelative` in `@auction/datetime`, a date after 24 hours". It is implemented
  correctly for past moments:
  - "just now" under 1 minute;
  - "N minutes ago" and "N hours ago", rounded down, with singular and plural;
  - at 24 hours and after, `formatDayMonth` in the zone given: "29 Oct", or "29 Sep 2025" when the year is not `now`'s.
- The signature `(then: Date, now: Date, zone: string)` matches the module's other formatters (`formatDayMonth` and
  `formatWhen` take `date, zone, now`, though in a different order; see the nits). The date part reuses `formatDayMonth`,
  so it is London-safe and has no `engineSept`. Owner rule "dates via @auction/datetime": met.

## Must fix

1. **Clock skew turns "just now" into today's date.** Any `then` after `now`, even by a few milliseconds, goes to the date
   branch. I checked this on the built `dist`:

   ```
   formatRelative(now + 1.5 s, now, "Europe/London") → "23 Nov"
   ```

   The main adopter is Bid's bid history, where `then` is a server timestamp and `now` is the browser clock. A bid placed
   a second ago on a client whose clock is slightly behind would read "23 Nov" at the top of the list, while older bids
   read "5 minutes ago". The test `now + 5 minutes → "23 Nov"` fixes this behaviour in place.
   - Allow a small tolerance: anything up to about 1 minute in the future counts as "just now".
   - Keep the date only for moments clearly in the future, which also covers CSW-101's sign-dropping case.
   - Add tests for `now + 200ms` and for `now + 2 minutes`.
2. **An invalid `Date` reads "NaN hours ago".** `NaN` fails every comparison and falls into the hours branch. I checked this
   on `dist`: `formatRelative(new Date("x"), …)` returns `"NaN hours ago"`. The siblings throw on an invalid date
   (`Intl.DateTimeFormat.format` raises a `RangeError`), and callers are expected to go through `toDate()` first. Either
   throw the same way or return `""`, and add a test. Never print "NaN".

## Should fix / nits

- **Adoption fit.** The fallback is a bare "29 Oct". Account's current wording is "Last active on Tue 29 Sep 2026"
  (`format-date.ts:75-82`), and Bid's bid history shows a bare relative phrase. After 24 hours "Last active 29 Oct" reads
  fine, but the call site cannot tell whether it got a relative or a date result, so it cannot add "on". Consider
  returning `{ text, relative: boolean }`, or documenting that callers must phrase around both forms. Decide this before
  Account adopts it.
- **Argument order.** `formatRelative(then, now, zone)` differs from `formatDayMonth(date, zone, now)` and
  `formatWhen(date, zone, now)`. Using `(then, zone, now)` would match the module and avoid swapped-argument bugs. Both
  args are `Date`, so the compiler would not catch a swap.
- **Name clash.** `date-fns` also exports `formatRelative`, with different output ("last Friday at 7:26 p.m."), and
  `bid-history.tsx:21` has a local `formatRelative`. A name like `formatTimeAgo` would make imports harder to confuse. This
  is optional, but cheap now and expensive after adoption.
- The module comment says "a page left open never says '23 days ago' about something that's still to come". The 24-hour
  rule handles past moments, and the future branch handles moments still to come. Two sentences would read more clearly
  than one.
- "just now" is lowercase. That is right for the mid-sentence use ("Last active just now"). A standalone cell (bid
  history) would need sentence case at the call site, so note that in the JSDoc.

## Edge cases checked (built `dist`, London zone)

| then / now | Result | OK? |
|---|---|---|
| 22 Nov 23:30 / 23 Nov 12:00 UTC | "12 hours ago" | yes |
| 31 Dec 2025 23:30 / 1 Jan 2026 01:00 | "1 hour ago" | yes, relative across the new year |
| 30 Dec 2025 23:30 / 1 Jan 2026 01:00 | "30 Dec 2025" | yes, the year is shown |
| 1 Jan 2026 00:30 / 31 Dec 2026 23:59 | "1 Jan" | yes |
| now + 1.5 s | "23 Nov" | **no** (Must fix 1) |
| Invalid Date | "NaN hours ago" | **no** (Must fix 2) |

The zone test (Tokyo vs London on 21/22 Nov) is good. It proves the day is read in the zone given.

## UI, accessibility, screenshots

There is no UI in this PR (a kit function with no call sites), so there are no screenshots and no visible change. Fonts,
accent and logo rules do not apply. When it is adopted, wrap the relative text in `<time dateTime={iso}
title={formatFullMoment(...)}>` so the exact moment stays available to assistive tech. Do that in the adoption PRs.

## Tests and checks

- `packages/datetime` `vitest --maxWorkers=2`: 286 passed, including the new `relative.test.ts`.
- `tsc` (package `typecheck`): clean. Package `build`: succeeds, and it emits `dist/relative.js` and `.d.ts`. It is
  exported from the index.
- Guardrails all pass: biome, ui-guardrails, client-boundary, deps, layers, datetime, client-copy, brand-name, legal-names,
  compositor, test-mocks, bid-public-kit and web-guardrails.
- Missing tests: future skew within tolerance, invalid date, and the exact 60s and 60m boundaries. 60s → "1 minute ago"
  is covered. 60m → "1 hour ago" is covered.

## Code quality

- It is small, pure and dependency-free, and it reuses `formatDayMonth`. That is single responsibility, with the date
  format owned in one place.
- The local `count` helper is the same as Account's `plural`. When Account adopts this, delete that copy.

## Earlier review on this branch

The review in commit `7338afcd` was written independently, at the same time, and also says **FIX FIRST** with the same
two blockers (clock skew and NaN). I reached them on my own and reproduced both on the built package. This review adds:

- the plan-scope note (kit half only, so no row closes yet);
- the adoption, argument-order and name-clash nits.

## Fixes after review

Fixed on `feat/datetime-format-relative` at `2d1e8141`, after merging `origin/main` (`d2b23256`) in. This covers this review and the earlier one in `7338afcd`.

### Must fix

1. **Clock skew turns "just now" into today's date.** Fixed.
   - A moment up to (not including) one minute after `now` reads "just now".
   - From one minute ahead it's the day, so a real future moment is still never "… ago".
   - Tests: +200 ms, +1.5 s and +59.999 s read "just now"; +1 minute, +2 minutes and days ahead read the day.
2. **An invalid `Date` reads "NaN hours ago".** Fixed. An invalid `then` or `now` throws `RangeError("Invalid time value")`, the same error the sibling formatters raise through `Intl`. Tested for both arguments.

### Should fix / nits

- **Plan scope: kit half only, no row closes.** Done in the PR description. It says CSW-101 and CSW-95 stay open, and lists the adoption PRs: bid history, the saleroom `Math.abs` and "Preview opens" label, organisation home, Account "Last active", and the date-only wrapper removal.
- **Adoption fit ("on 29 Oct").** Fixed. A new `formatRelativeParts(then, zone, now)` returns `{ text, relative }`, so Account can phrase the day form differently. `formatRelative` returns its `text`.
- **Argument order.** Fixed. It's now `(then, zone, now)`, the order of `formatDayMonth` and `formatWhen`. There are no callers yet, so nothing else changes.
- **Name clash with date-fns and `bid-history.tsx`.** Kept the name `formatRelative`, because the plan and CSW-101 name it that way. The JSDoc says it isn't date-fns' `formatRelative`. The bid-history local copy is deleted when that page adopts it (adoption PR 1).
- **Module comment.** Rewritten as separate sentences: past moments, then future ones.
- **Lower-case "just now".** Documented in the JSDoc: it's for use mid-sentence, and a standalone cell capitalises it.
- **`it.each` title "59999ms ago".** Fixed. The cases are named ("a millisecond short of a minute ago reads 'just now'").
- **Missing tests.** Added: future skew within and beyond tolerance, invalid date, 1 hour − 1 ms, and the October clock change.
- **`<time dateTime title>` wrapping and deleting Account's `plural`.** These are adoption work, listed in the PR body. Not part of this kit PR.

### Gates

- `packages/datetime`: `vitest --maxWorkers=2`, 291 pass. `tsc --noEmit` and `build` pass.
- `biome check`. `lint:ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`: all pass.
- Screenshots: not applicable. There's no UI until adoption.

## Final recheck (head 2d1e8141)
Verdict: SHIP

Re-checked on `2d1e8141`, the current PR head. It merges cleanly with today's `main` (`1df7caeb`). On that merge, `packages/datetime` tests (291) and `tsc` pass too.

### Every finding from both reviews

| Finding | Source | Status on `2d1e8141` |
|---|---|---|
| Clock skew: a moment just after `now` read as today's date | both reviews, must fix | **Fixed.** On the built `dist`: +200 ms, +1.5 s and +59.999 s read "just now"; +60 s reads "23 Nov". |
| Invalid `Date` read "NaN hours ago" | both reviews, must fix | **Fixed.** An invalid `then` or `now` throws `RangeError("Invalid time value")`, like the sibling formatters. Tested for both. |
| Kit half only, so no audit row closes | this review | **Fixed in the PR body.** CSW-101 and CSW-95 are marked open, and the five adoption PRs are listed (including the saleroom `Math.abs` and "Preview opens" label). |
| Call site can't tell relative from day ("on 29 Oct") | this review, should fix | **Fixed.** `formatRelativeParts` returns `{ text, relative }`. |
| Argument order differs from `formatDayMonth` and `formatWhen` | this review, nit | **Fixed.** It's now `(then, zone, now)`. |
| Name clash with date-fns and `bid-history.tsx` | this review, optional | **Kept by choice**, because the plan and CSW-101 name it `formatRelative`. The JSDoc says it isn't date-fns'. The bid-history copy goes in adoption PR 1. Accepted. |
| Module comment ran two ideas together | this review, nit | **Fixed.** |
| Lower-case "just now" in a standalone cell | both reviews, should fix | **Documented** in the JSDoc, and adoption PR 1 capitalises it. |
| `it.each` title "59999ms ago" | earlier review, nit | **Fixed.** The cases are named. |
| Missing tests: skew, invalid date, exact boundaries | this review | **Fixed.** Boundaries at 59.999 s, 60 s, 1 h − 1 ms, 1 h, 23h59m and 24 h, plus skew, invalid date and the October clock change. |
| `<time dateTime title>` wrapping; delete Account's `plural` | this review | **Adoption work**, listed in the PR body. Correctly not in this kit PR. |

### Behaviour on the built `dist` (London, now = 23 Nov 2026 12:00Z)

| then − now | Result |
|---|---|
| 0, −1 ms | "just now" |
| −60 s | "1 minute ago" |
| −(1 h − 1 ms) | "59 minutes ago" |
| −1 h | "1 hour ago" |
| −(24 h − 1 ms) | "23 hours ago" |
| −24 h | "22 Nov" |
| −30 days | "24 Oct" |
| 29 Sep 2025 | "29 Sep 2025" (`relative: false`) |
| +59.999 s / +60 s | "just now" / "23 Nov" |

Nothing new broke. The diff is three files in `packages/datetime` (`relative.ts`, its test, one `index.ts` export). Nothing else imports it yet.

### Gates on `2d1e8141`

- `packages/datetime` `vitest run --maxWorkers=2`: 18 files, 291 tests pass.
- `tsc --noEmit` and `build` pass, and `dist` exports `formatRelative`, `formatRelativeParts` and `RelativeParts`.
- `biome check` on the changed files.
- 14 guardrail lints pass: `ui-guardrails`, `client-boundary`, `deps`, `layers`, `web-guardrails`, `staff-legacy-shell`, `web-barrel-imports`, `bid-public-kit`, `datetime`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`.
- CI on `2d1e8141`: all 38 checks finished, every one success or skipped (path-filtered), including `ci-result`, `static-checks`, `build`, `test` and `ui-chromium`.
- Screenshots: not applicable. There's no UI until adoption.

Both blockers are fixed, and every should-fix is either done or deliberately kept with a reason.

## Final recheck (head 2d1e8141)

Verdict: SHIP

I re-read the whole review: both FIX FIRST reviews (`7338afcd` and `4c6dff62`) and the "Fixes after review" section. Then I checked the current PR head `2d1e8141`. It hasn't changed since the fixes, and it merges cleanly onto `origin/main` `ae0a039d`. The two commits that landed on `main` since then (#1668, #1671) touch only `apps/shop` and `packages/ui`.

### Blocking items

1. **Clock skew.** Fixed. Checked on the built `dist` (London, now 23 Nov 12:00Z):
   - +200 ms, +1.5 s and +59.999 s read "just now";
   - +1 minute and +2 minutes read "23 Nov", never "… ago".
2. **Invalid `Date`.** Fixed. An invalid `then` or `now` throws `RangeError: Invalid time value`, and "NaN" is never printed.

Boundaries on `dist`:
- 0 and 59.999 s read "just now";
- 60 s reads "1 minute ago", and 1 h − 1 ms reads "59 minutes ago";
- 1 h reads "1 hour ago", and 24 h − 1 ms reads "23 hours ago";
- 24 h reads "22 Nov".

`formatRelativeParts` on 29 Sep 2025 gives `{ text: "29 Sep 2025", relative: false }`. Both functions are exported from the package index.

### Should fix / nits

These are all addressed as the fixes section says:
- argument order `(then, zone, now)`;
- `formatRelativeParts`;
- the module comment and JSDoc (lower-case "just now", not date-fns);
- named test cases;
- the PR body: kit half only, CSW-101 and CSW-95 stay open, and five adoption PRs are listed.

Keeping the name `formatRelative` is acceptable, because the JSDoc covers it.

### Checks on the head

- `packages/datetime`: `vitest run --maxWorkers=2` passes: 18 files, 291 tests. `tsc --noEmit` passes, `build` passes, and `biome check` is clean.
- All 22 `lint:*` guardrails pass, including `datetime`, `ui-guardrails`, `client-boundary`, `deps`, `layers`, `route-js-budget` and `test-mocks`.
- CI on `2d1e8141`: `ci-result` and every job pass. The browser gates and the shop smoke are skipped by path filter.
- Screenshots (light, dark, 375px): not applicable. There's no UI, and nothing renders it until the adoption PRs.

Nothing new is broken. Ship it.
