Verdict: FIX FIRST

# Review of #1660: feat(datetime): one formatRelative, relative only within 24 hours (CSW-101 kit)

Reviewed at `01e20f3c` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 5.2, PR 3, "`@auction/datetime`: one date-only and one relative formatter, with the product wrappers removed (CSW-95, CSW-101)". Wave 4.
- The PR ships the kit half only and says so. That is acceptable under the plan's wave rule ("starting with each group's kit PR"), as long as the adoption PRs follow.
- CSW-101 asks for "one `formatRelative` in `@auction/datetime` (date after 24 hours)". This matches: relative words only under 24 hours, then the house `formatDayMonth` ("29 Oct", "29 Sep 2025"). No `engineSept`.
- The second half of CSW-101, "hide or reword past preview labels" (saleroom `Math.abs`), is not in this PR. It is adoption. The PR should name it as still open so the row is not closed early.
- CSW-95: the PR says `formatDate` already exists. That's right. No change needed.

## Correctness: DST, time zones, `@auction/datetime`

Checked against the built `dist`, not only the unit tests:

| Case | Result | OK |
|---|---|---|
| Spring forward, 2026-03-29 00:30Z to 23:00Z (London) | "22 hours ago" | yes, elapsed time is real milliseconds |
| Autumn back, 2026-10-24 23:30Z to 2026-10-25 23:00Z | "23 hours ago" (23.5 h real) | yes |
| Day after 24 h, New York zone | "22 Nov" in the given zone | yes |
| Year boundary, 31 Dec to 1 Jan | "31 Dec 2026" | yes |
| Unknown zone | throws `Invalid time zone` | acceptable, same as the other formatters |
| Moment 200 ms in the future (`then` > `now`) | **"23 Nov"** | **no, see 1** |
| Invalid `Date` | **"NaN hours ago"** | **no, see 2** |

Relative counting uses epoch milliseconds, so DST can't skew it, and the day uses `formatDayMonth` in the zone given. It's built on `@auction/datetime` as the rules ask.

## Must fix

1. **Clock skew shows today's date for something that just happened.** Any `then` later than `now` falls to `formatDayMonth`. A bid timestamped by the server and rendered against a client `now` a few hundred milliseconds behind reads "23 Nov" instead of "just now". It happens whenever server and client clocks differ. Proposed fix: treat a small future offset (under one minute) as "just now", and keep the date only for real future moments. Add a test for `then = now + 200ms`.
2. **An invalid date reads "NaN hours ago".** `NaN` fails every comparison, so it falls through to the hours branch. Return an empty string, or throw like `formatDayMonth` does. Do the same as the module's other formatters, and add a test.

## Should fix (non-blocking)

- "just now" is lower case. It is right inside a sentence ("Last active just now"). Bid history shows the value alone in a cell, where house sentence case wants "Just now". Document that callers capitalise, or add a `{ standalone: true }` option at adoption time.
- The `it.each` title `"says %ims ago as '%s'"` prints "says 59999ms ago". It's fine, but naming the cases would read better.

## Clean code

- Pure, small, one responsibility, no new dependency. `count()` is private. Good.
- No callers yet, so the export is dead code until adoption. That's acceptable for a kit PR.

## Tests and gates run

- `packages/datetime`: `vitest run --maxWorkers=2`: 18 files, 286 tests pass. `tsc --noEmit` passes. `build` passes.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.
- Screenshots: not applicable. There's no UI until adoption.

## Owner rules

There's no visual surface. Fonts, accents and the logo are untouched.

## Conflicts and merge order

There are no textual conflicts with #1657, #1658, #1659, #1661, #1662 or #1663, and it applies cleanly on `main`. It can merge first once the two fixes land.

## Wave 4/5 set: conflicts and merge order (#1657–#1663)

- **Textual conflicts:** none. Every pair of the seven branches merges cleanly with `git merge-tree`, and each applies cleanly on `main` `1edf444b`.
- **Shared files:** #1657 and #1661 both add `axe-core` and edit `pnpm-lock.yaml`. They merge cleanly today. If the lockfile drifts, regenerate it with `pnpm install` rather than hand-merging.
- **Semantic overlap:**
  - #1658 changes the untyped button in `recommendation-watchlist-button.tsx`, which #1663 renames. Its own classes win, so the two don't interact.
  - #1662 and #1659 both touch `@auction/ui`, but in different components.
- **Suggested order:**
  1. #1659 (SHIP);
  2. #1660 (after its two fixes);
  3. #1658 (after its fixes, as group 7's kit PR);
  4. #1662 (after its fixes);
  5. #1661 (SHIP);
  6. #1657 (after its fix);
  7. #1663 (after its fixes, with the e2e updates in the same PR).

  Kit PRs go first, then adoption. Within the wave, any order is safe.
