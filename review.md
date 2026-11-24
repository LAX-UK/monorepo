Verdict: FIX FIRST

# Review of #1663: fix(web): Bid says Watching, Watch and Stop watching for saved lots (CSW-110)

Reviewed at `dbb941dc` against `main` at `1edf444b` (re-checked: still applies cleanly on `2167ab99`). Independent review. The PR branch was not changed.

## Plan and audit match

- Plan: group 5.1, PR 3, "Bid web: watch naming (CSW-110)". Wave 4. CSW-110 asks for "Watching", "Watch" and "Stop watching" on Bid, and for Bid vs lax.art naming to be recorded as a deliberate choice.
- Done:
  - the notification badge ("Watching");
  - the heart buttons ("Watch {lot}", "Stop watching {lot}", "Sign in to watch {lot}");
  - the list action ("Unwatch" → "Stop watching");
  - the notification preference label and description;
  - the toggle announcements ("Now watching", "Stopped watching");
  - the onboarding recommendation button's visible text ("Watch", "Watching").
- Not done:
  - the recommendation button's **accessible name** (see 2);
  - one stray "watchlist" in client copy (see 3);
  - the "deliberate choice" record that lax.art keeps "Favourites". The PR adds no note to the audit or the copy list.

## Must fix

1. **E2E breaks, and two e2e checks pass without testing anything.** `apps/web/e2e/lot-card-clean-image.spec.ts` finds the save hearts by the old wording:
   - `:229`, `getByRole("button", { name: /watchlist/ })` on the "Lot N" line. It now matches nothing, so `toBeVisible()` **fails**.
   - `:183`, the overlap check that filters buttons by `/watchlist/i` in `aria-label`. It now finds no hearts, so "0 overlaps" **passes vacuously**. The guard that no heart sits on a picture is switched off.
   - `:197`, `cards.getByRole("button", { name: /watchlist/ })`. It's now empty, so the per-heart loop runs zero times and **passes vacuously**.

   Update all three to the new names. For example, match `/^(Watch|Stop watching|Sign in to watch) /`. Better, add a `data-testid` on the heart, so a copy change can't silently empty a guard again. Also assert `hearts.count() > 0` before the loop.
2. **The recommendation button's name no longer contains its visible label** (WCAG 2.5.3, label in name). In `apps/web/src/components/onboarding/recommendation-watchlist-button.tsx:33`:
   - the visible text is now "Watch" or "Watching";
   - the `aria-label` is still "Add {lot} to watchlist" or "Remove {lot} from watchlist".

   Voice-control users who say "Watch" won't hit it, and it still uses the word the row removes. Make it `Watch {lot}` (with `aria-pressed` carrying the state), matching the heart. Then update `apps/web/e2e/identity-onboarding.spec.ts:116` (`/add .* to watchlist/i`), which only passes today because the old label was kept.
3. **One "watchlist" is left in client copy:** `apps/web/src/components/dashboard/watchlist/lot-reminder-dialog.tsx:84`, "It arrives the way your watchlist alerts do." Suggested: "It arrives the way your Watching alerts do." The privacy page mentions ("watchlist activity", "manage watchlists") are legal text. Leave them, or route them through the legal owner, and say which.

## Should fix (non-blocking)

- The error "We couldn’t update Watching. Try again." reads oddly, because "Watching" is a page name used as an object. Suggested: "We couldn’t update this lot. Try again." or "We couldn’t change Watching for this lot. Try again."
- Record the Bid "Watching" vs lax.art "Favourites" decision, as the row asks. One line in the copy list or the audit doc is enough.

## Visual check (done myself)

- I rendered the real `ArtworkWatchToggle` (list action, both states) and `RecommendationWatchlistButton` (both states) from `main` and from this branch, with Bid web's compiled CSS, in light and dark, at 375px and 1280px.
- Only the words change. "Stop watching" fits at 375px next to "Watch" without wrapping.
- The list action is 36px tall at fine pointer, the same as on `main` (not made worse here).

## Tests and gates run

- `apps/web`:
  - `tsc --noEmit` passes.
  - `vitest --maxWorkers=2` on `src/components/marketing`, `sections/artwork`, `onboarding`, `lot-card`, `dashboard/notifications`, `dashboard/watchlist`, `src/lib/watchlist` and `src/lib/notifications`: 413 tests pass (10 skipped).
  - The unit tests are green, but they don't cover the e2e selectors in Must fix 1. Those were checked by reading the specs against the new labels; e2e needs the staging stack.
- `biome check`.
- Guardrails: `lint:ui-guardrails`, `lint:web-guardrails`, `lint:bid-public-kit`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:compositor`, `lint:staff-legacy-shell`, `lint:datetime`, `lint:web-barrel-imports`, `lint:client-boundary`, `lint:test-mocks` and `lint:deps`. All pass.

## Conflicts and merge order

- There are no textual conflicts with the other six PRs.
- `recommendation-watchlist-button.tsx` is also one of the untyped buttons that #1658's default change reaches. Its own surface and text classes win, so the two don't interact.
- Merge after the fixes, in any order relative to the others.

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

## Screenshots

In `review-shots/`: before (`main`) and after (this PR), light and dark, 375px and 1280px. Files starting `touch-` were captured with touch emulation.
