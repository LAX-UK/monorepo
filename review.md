Verdict: SHIP

# Review of PR #1663: Bid says Watching, Watch and Stop watching for saved lots (CSW-110)

## Update: re-reviewed at head `d426dda5`

While this review was being written, the PR gained `d426dda5` and a merge of `main`. I re-ran everything on `d426dda5` merged onto `origin/main` at `d2b23256`, with no conflicts.

How the four blockers stand:

1. **The `@smoke` e2e is fixed.** `lot-card-clean-image.spec.ts` now finds hearts by `/^(Watch|Stop watching|Sign in to watch) /`. The grid check also counts the hearts it finds and fails at zero, so a future copy change can't pass with nothing checked. That's better than I asked for. `identity-onboarding.spec.ts` finds `/^Watch(ing)? /`.
2. **The onboarding accessible name is fixed.** The `aria-label` is gone, and the name is now the visible word plus an sr-only lot title ("Watch {lot}" or "Watching {lot}"), with `aria-pressed` giving the state. That passes WCAG 2.5.3 and is tested.
3. **The leftover variants are fixed.**
   - In-app, push and WhatsApp titles in the API and worker: "A lot you’re watching is now live" and "A lot you’re watching ends soon", with tests in both factories.
   - The search page now says "Watch lots to follow them in Watching."
   - Watching's loading, error and fetch-error copy now say "the lots you’re watching".
   - The reminder dialog now says "your Watching alerts".
   - The lot page's outlined toggle went from Follow/Following and Save/Saved to Watch/Watching.
   - Account's data export now says "watched lots".
   - The glossary records Bid Watching against lax.art Favourites as deliberate, as the plan asks.
4. **Not changed, and now non-blocking.**
   - The settings row people see, and the email footer, still say "Lots you watch" (`alert-matrix-copy.ts:20`, `watched-lot-reminder.tsx`).
   - `NOTIFICATION_PREFERENCE_EVENTS[*].label` is still not shown anywhere.
   - "Lots you watch" uses the same verb as the glossary and matches the email footer word for word. It reads as consistent, so I'm no longer blocking on it.
   - A follow-up should either rename the row and the footer to "Watching" together, or delete the unused registry labels and their test so nobody edits dead copy again.

New nit (non-blocking):

- `dashboard-copy.ts:160` says "We couldn’t load the lots you’re watching", and `dashboard-fetch-errors` builds "The lots you’re watching couldn't be loaded". Each sentence now mixes a straight and a curly apostrophe. Fix it in passing on any further push, or leave it to the CSW-49 apostrophe lint.

Re-run on the new head:

- `apps/web`: `vitest` passes for `lot-card`, `marketing`, `sections/artwork`, `onboarding`, `dashboard/notifications`, `dashboard/watchlist`, `dashboard/settings`, `lib/notifications`, `lib/watchlist`, `lib/dashboard` and `app/(client)`: 97 files, 542 tests, 10 skipped as on `main`. `tsc` passes.
- `apps/api`: the notification factory and watched-lot reminder tests pass (22 tests). `tsc` passes.
- `apps/worker`: the notification factory test passes. `tsc` passes.
- `apps/account`: the data-export panel test passes.
- `biome` and the guardrail lints pass (`ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `legal-names`, `test-mocks`, `deps`, `e2e-tags`, `layers`).
- Playwright wasn't run (it needs the full stack). I read both e2e changes and they're correct.

## Update 2: re-checked at head `50eed214`

`50eed214` closes the last open point (old blocker 4):

- The settings row people see is now "Watching" (`ALERT_ROW_COPY.watching.label`), with a test that no settings row says "watchlist" or "saved lot".
- The email and domain comments name the switch "Watching".
- Account's export heading is now "Watching and alerts".
- "lots you watch" stays only as a verb inside sentences: the alert preset description and the export summary. It's consistent with the glossary.
- The registry's unused `label` fields are still in place. That's harmless now that the shown row agrees, and can be cleaned up later.

Re-run on `50eed214` merged onto `origin/main`:

- `apps/web`: `vitest` passes for `lib/notifications` and `dashboard/settings` (12 files, 78 tests). `tsc` passes.
- `apps/api`: the watched-lot reminder test passes.
- `packages/identity-contracts`: `tsc` passes, and `vitest` passes (332 tests).
- `biome` is clean.

The verdict stays **SHIP**. The only open item is the mixed-apostrophe nit above.

The original review, for head `dbb941dc`, follows unchanged for the record.

---

Original verdict at dbb941dc: FIX FIRST

# Review of PR #1663: Bid says Watching, Watch and Stop watching for saved lots (CSW-110)

Reviewed head `dbb941dc`, merged locally onto `origin/main` at `2167ab99` with no conflicts. The PR branch was not changed. This review was done independently, as a second opinion on top of the earlier note on this branch.

## Does it match the plan and the audit?

Partly. Plan group 5.1, PR 3 is "Bid web: watch naming (CSW-110)". The shared copy list says: "Watching", "Watch" and "Stop watching" on Bid, with lax.art's "Favourites" recorded as deliberate. The owner asked for every product and email to be checked for leftover variants.

What the PR changes is correct and well tested:

- Heart: "Watch {lot}", "Stop watching {lot}", "Sign in to watch {lot}". Announcements: "Now watching" and "Stopped watching". Error: "We couldn’t update Watching. Try again."
- Lot list action: "Unwatch" becomes "Stop watching".
- Onboarding button's visible text: "Watch" and "Watching".
- Inbox type label: "Watching".
- lax.art "Favourites" is recorded as deliberate. The AML "watchlist screening" sanctions term and the API ids are rightly left alone.

The sweep is not complete, though, and one change breaks a smoke e2e.

## Blockers

### 1. A `@smoke` e2e breaks

`apps/web/e2e/lot-card-clean-image.spec.ts` finds the lot-card heart by the old name:

- `:229`: `card.getByTestId("lot-card-lot-line").getByRole("button", { name: /watchlist/ })`, followed by `toBeVisible()`. The heart is now "Watch …", "Stop watching …" or "Sign in to watch …", so this finds nothing and fails.
- `:197`: the same locator inside a loop. It now matches zero hearts, so the "heart is on the Lot line" check passes without testing anything.

The PR body says "No e2e names the old strings". These two do. Update them to `/^(Watch|Stop watching|Sign in to watch) /`.

### 2. The onboarding button's accessible name is still the old wording

`apps/web/src/components/onboarding/recommendation-watchlist-button.tsx:33` still has:

```
aria-label={`${watching ? "Remove" : "Add"} ${lotTitle} ${watching ? "from" : "to"} watchlist`}
```

- The `aria-label` overrides the newly visible "Watch" / "Watching", so screen readers still hear "Add … to watchlist".
- Speech-input users can't say the visible label: WCAG 2.5.3, Label in Name.
- Make it "Watch {lot}" or "Stop watching {lot}", matching the heart, or drop the `aria-label` and keep the visible text with the lot title in an sr-only span.
- Then update `e2e/identity-onboarding.spec.ts:116` (`/add .* to watchlist/i`), which today still passes only because of this leftover.

### 3. Bid has other leftover names for saved lots

All of these are user-facing:

| Where | Text now | Suggested |
|---|---|---|
| `apps/api/src/services/notification.factory.ts:106,118` and `apps/worker/src/lifecycle/worker-notification-factory.ts:80,92` (in-app and push titles) | "Saved lot is now live", "Saved lot ending soon" | "Lot you’re watching is now live", "Lot you’re watching ends soon". Same wording in both factories. |
| `apps/web/src/app/(marketing)/search/page.tsx:334` | "Save lots to your watch list to follow them in Watching." | "Watch lots to follow them in Watching." |
| `apps/web/src/lib/dashboard/dashboard-fetch-errors.ts:108` | "The lots you follow" | "The lots you’re watching" |

The notification titles matter most. The inbox row now shows the type label "Watching" next to the title "Saved lot …".

### 4. The settings change edits words that aren't shown

- `NOTIFICATION_PREFERENCE_EVENTS[*].label` and `.description` are not displayed anywhere. Only tests import the array.
- The settings table people actually see reads `ALERT_ROW_COPY` in `apps/web/src/lib/notifications/alert-matrix-copy.ts:20`: "Lots you watch", "When a watched lot opens or has news".
- The email footer and the reminder email refer to the same switch: "Lots you watch", in `packages/email/src/templates/watched-lot-reminder.tsx` and `packages/domain/src/watched-lot-reminder.ts`.
- So the PR's claim "Notification settings: Watching" isn't true for users, and the new registry test pins unused data.
- **Fix, one of:**
  - Rename the shown row and every place that names that switch, in Bid and in the emails, to "Watching".
  - Record "Lots you watch" as the agreed name for the switch, and revert or remove the unused labels and their test.
- Either is fine, but the settings page, the email footer and the inbox should all use the same name.

## Non-blocking (record, or a follow-up)

- `alert-matrix-copy.ts`: "Before a lot you bid on or watch closes" uses the verb correctly. No change needed.
- `notification-preferences-registry.ts:109` says "When watched lots or active bids…". It's unused, as in blocker 4.
- **LAX Account:**
  - `apps/account/src/components/data-export-panel.tsx:25` lists "watchlist".
  - `packages/identity-contracts/src/subject-export.ts:497` has the heading "Watchlist and alerts".
  - These are Account's data-export words for Bid data. The plan scopes 5.1 PR 3 to Bid, so a 5.1 follow-up should align them ("Watching and alerts").
- The privacy notice says "watchlist activity" (`(marketing)/privacy/page.tsx:60`). That's legal text, so change it only through the legal review.
- The staff email-template label "Watched lot reminder" (`packages/email/src/template-labels.ts:67`) is staff-only and acceptable.
- `artwork-watch-toggle.tsx` still has an `outlined` appearance labelled "Follow" / "Following" (or "Save" / "Saved"). No caller in `apps/web/src` passes `appearance="outlined"`. Delete it, or rename it if it's used.
- The heart still changes its name and also reports `aria-pressed` ("Stop watching X, pressed"). That's CSW-77 and belongs to its own PR (group 8, PR 7). Noting it so it isn't lost.

## Owner rules

- Words only: no style, accent, font or logo change.
- The copy uses curly apostrophes and UK English.
- "Copy consistent across products and emails" is **not met yet**. See blockers 3 and 4.

## Tests and gates (on the merge with `origin/main`)

- `vitest run` over `src/components/lot-card`, `marketing`, `sections/artwork`, `onboarding`, `dashboard/notifications`, `dashboard/watchlist`, `dashboard/settings` and `settings`, plus `src/lib/notifications` and `src/lib/watchlist`, with `--maxWorkers=2`: 71 files and 421 tests pass, 10 skipped.
- `tsc --noEmit` (apps/web): passes.
- `pnpm build` (apps/web, production): passes. The PR didn't run it.
- `biome check` on the changed files: clean.
- Guardrails: `lint:ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps` and `e2e-tags`: all pass.
- Playwright wasn't run (it needs the full stack). The failure in blocker 1 follows from reading the code.
- Screenshots: none taken. The change is words only, with no style change. The words and accessible names were checked through the tests and the code.

## Code quality

- The literal swaps are clean and the tests assert accessible names, which is good.
- The verb ("Watch …") and the announcements now read as one voice.
- Once the blockers are fixed, the strings would be better in one small `WATCH_COPY` module, so the heart, the list action, onboarding and notifications can't drift again. That fits the "one shared copy list" in plan 5.1.

## Final recheck (head 50eed214)
Verdict: SHIP

Rechecked PR head `50eed21439d8d36b9d49756ab549cd1a6a01cf96`, merged locally onto the current `origin/main` at `1df7caeb`, with no conflicts. The PR branch was not changed.

I collected the findings from both reviews on this branch: the first at `dbb941dc` (`749974aa`), and the second independent one (`6eeab5fe`). I also read both "Fixes after review" sections from the branch history (`3c49e68b`, `09b32f49`), which later rewrites of this file dropped.

### Blocking items from both reviews, on the current head

1. **The `@smoke` e2e selectors** in `lot-card-clean-image.spec.ts`: fixed.
   - All three places use `heartName = /^(Watch|Stop watching|Sign in to watch) /`: the overlap check, the grid loop and the Lot-line heart.
   - The grid test fails if it checks no hearts (`heartsChecked > 0`).
   - `identity-onboarding.spec.ts` finds `/^Watch(ing)? /`.
2. **The onboarding button's accessible name** (WCAG 2.5.3): fixed.
   - There's no `aria-label`. The name is the visible word plus an sr-only lot title, and `aria-pressed` carries the state.
   - In Chromium the names are "Watch Untitled (Blue Study), 1962" (not pressed) and "Watching Untitled (Blue Study), 1962" (pressed).
3. **Leftover names for watched lots**: fixed.
   - The in-app, push and WhatsApp titles in `apps/api` `notification.factory.ts:106,118` and `apps/worker` `worker-notification-factory.ts:80,92` are "A lot you’re watching is now live" and "A lot you’re watching ends soon".
   - `search/page.tsx:334` says "Watch lots to follow them in Watching."
   - `lot-reminder-dialog.tsx:84` says "your Watching alerts".
   - `dashboard-fetch-errors.ts:108` says "The lots you’re watching".
4. **The settings row people see**: fixed. It's "Watching" (`alert-matrix-copy.ts:20`), the same as the inbox type label and the page, and a test checks it.

### My own sweep by meaning, across every product and email

I grepped `apps/*` and `packages/*` (excluding tests) for watchlist, watch list, saved lot, unwatch, the lots you follow, lots you watch, Follow and Save near "lot", Favourite, bookmark and "added to".

- **Bid:** every shown name for the thing is now Watch, Watching, Stop watching, Sign in to watch, "a lot you’re watching", or "watched lot(s)" as an adjective ("Nothing watched yet", "Search watched lots", the list's `aria-label` "Watched lots", the settings description "When a watched lot opens or has news"). All agree with the glossary.
- **Kept on purpose:**
  - Artist and sale "Follow" / "Following" refer to a different thing.
  - Staff AML "watchlist" is sanctions screening.
  - The privacy notice ("watchlist activity", "manage watchlists", "lots viewed or followed") waits for legal review.
  - The staff email-template label "Watched lot reminder".
- **LAX Account:** the data export says "watched lots", and the identity-contracts heading says "Watching and alerts".
- **lax.art, Shop and the kits:** no variants for Bid's watched lots. lax.art's Favourites is recorded as deliberate in the glossary.
- **Emails:** `watched-lot-reminder` shows no switch name. Its subject is "Bidding has opened on {lot}" or "{lot} closes soon". Nothing says watchlist or saved lot.

### Checks on the merge with `origin/main`

- CI is green on `50eed214`. `ci-result`, `build`, `test`, `browser-gates`, `account-browser-gates`, web vitest 1 to 8 and the shop smoke all pass. `art-browser-gates` was skipped by its path filter.
- `apps/web`:
  - `vitest --maxWorkers=2` over `lot-card`, `marketing`, `sections/artwork`, `onboarding`, `dashboard`, `settings`, `lib/notifications`, `lib/watchlist`, `lib/dashboard`, `app/(client)` and the search route: 143 files, 761 tests pass, 10 skipped as on `main`.
  - `tsc` and `next build` (production) pass.
- `apps/api`:
  - `vitest --maxWorkers=2` over the notification factory, the dispatcher, the reminder and `subject-export`: 16 files, 299 tests pass, 7 skipped.
  - `tsc` passes.
- `apps/worker`:
  - `vitest` on `src/lifecycle` passes: 15 tests, 4 skipped.
  - `tsc` passes.
- `apps/account`:
  - `vitest --maxWorkers=2`: 123 files, 1,088 tests pass.
  - `tsc` passes.
- `packages/identity-contracts`: 332 tests pass, and `tsc` passes.
- `tsc` passes for `packages/domain`, `packages/email` and `packages/persistence`.
- `biome check` on the changed files is clean.
- Guardrails, all passing: `ui-guardrails`, `client-boundary`, `web-guardrails`, `bid-public-kit`, `web-barrel-imports`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `test-mocks`, `deps`, `staff-legacy-shell`, `layers`, `datetime`, `e2e-tags` and `e2e-portfolio`.
- Playwright e2e wasn't run locally, because it needs the full stack. CI's `browser-gates` passed, and I read both changed specs against the new names.

### Screenshots

8 shots, not committed:
- Rendered with Bid web's compiled CSS, in light and dark, at 375px (touch) and 1280px.
- Every `ArtworkWatchToggle` appearance (default, outlined block, list action, sticky bar), watching and not, plus signed out, and the onboarding button in both states.

Results:
- Only the words change, and nothing wraps at 375px. "Stop watching" in the list action is 141px wide.
- Heights at 375px are 44px, and 48px for onboarding.

### Not blocking

- `DASHBOARD_EMPTY.watchlist` in `apps/web/src/lib/dashboard/dashboard-copy.ts:86` still says "Follow lots you like".
  - Nothing renders it. The shown empty state is "Nothing watched yet" in `watching-view.tsx:322`.
  - It's dead copy, like the unused registry labels. Delete it or align it in a follow-up.
- The mixed-apostrophe nit from the earlier update still stands: "We couldn't load the lots you’re watching" (`dashboard-copy.ts:160`) and the fetch-error sentence. Leave it to the CSW-49 apostrophe lint.
- The PR body is stale.
  - It still says "No e2e names the old strings".
  - It gives the heart error as "We couldn’t update Watching", which is now "We couldn’t change Watching for this lot".
  - It doesn't mention the API, worker, Account, email-comment and glossary changes.
  - Updating it before merge would keep the record accurate.
- GitHub reports the PR as mergeable (`clean`) now that CI has finished.
