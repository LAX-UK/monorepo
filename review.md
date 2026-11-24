Verdict: FIX FIRST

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

## Fixes after review

These were fixed on `fix/web-watch-naming` in `d426dda5` and `50eed214`. This section covers both reviews on this branch. The second review's blockers 1–3 are the same as the first review's Must fix 1–3, plus the table below. Its blocker 4 is covered at the end of this section. `origin/main` was merged in first (no rebase).

### Must fix

1. **E2E broken, and two checks passing on nothing.** Fixed in `apps/web/e2e/lot-card-clean-image.spec.ts`.
   - All three selectors now match the new heart names: `/^(Watch|Stop watching|Sign in to watch) /`.
   - The overlap check gets the same pattern.
   - The grid test counts the hearts it checked across every grid and fails if the count is 0. A future copy change can't empty the guards silently again.
   - I used a name guard rather than a new `data-testid`, so the test still checks what a person hears.
2. **Recommendation button: the label is not in the name (WCAG 2.5.3).** Fixed in `recommendation-watchlist-button.tsx`.
   - The old `aria-label` is gone. The name is now the visible word plus an sr-only lot title: "Watch {lot}", then "Watching {lot}". `aria-pressed` carries the state.
   - `identity-onboarding.spec.ts` now finds it by `/^Watch(ing)? /`.
   - `recommendation-watchlist-button.test.tsx` had been left on the old names and failed against the PR. It is updated and covers both states.
3. **"watchlist" left in client copy.** Fixed.
   - `lot-reminder-dialog.tsx` now reads "It arrives the way your Watching alerts do."
   - The privacy page's "watchlist activity" and "manage watchlists" are legal text, so they are left for the legal owner. The glossary entry says so.

### Should fix

- **"We couldn’t update Watching."** It's now "We couldn’t change Watching for this lot. Try again." The test is updated.
- **Record Bid vs lax.art naming.** Added to `docs/onboarding/05-glossary.md` under "Watching (Bid) and Favourites (lax.art)". It's a deliberate split.
  - Bid uses Watching, Watch, Stop watching and "a lot you're watching". lax.art uses Favourites.
  - "Watchlist" is kept only in code names, API paths and the privacy notice.
  - The AML sanctions "watchlist" is a different thing and keeps its name.

### Sweep by meaning (not just "watchlist")

These variants for the same thing, a lot the person keeps an eye on, were also changed:

| Where | Was | Now |
|---|---|---|
| Lot page main toggle and the "more from" rail (`artwork-watch-toggle.tsx` outlined block, on every Bid lot page) | "Follow" / "Following" / "Sign in to follow". The unused `notifyIfRelisted` variant said "Save" / "Saved". | "Watch" / "Watching" / "Sign in to watch" |
| `search/page.tsx` description | "Save lots to your watch list to follow them in Watching." | "Watch lots to follow them in Watching." |
| `watching/loading.tsx` | "Loading the lots you follow" | "Loading the lots you’re watching" |
| `dashboard-fetch-errors.ts`, `dashboard-copy.ts` | "The lots you follow…" | "The lots you’re watching…" |
| In-app, push and WhatsApp titles: `apps/api` `notification.factory.ts` and `apps/worker` `worker-notification-factory.ts` | "Saved lot is now live" / "Saved lot ending soon" | "A lot you’re watching is now live" / "A lot you’re watching ends soon" |
| LAX Account data-export list (Bid's contents) | "…messages, watchlist" | "…messages, watched lots" |
| Notification preference "Lost auctions" | "When an auction you followed closes without you winning." Wrong: it's sent to bidders. | "When a lot you bid on closes without you winning." |

These were left as they are, on purpose:

- **Follow:** artist follow and sale follow ("Following") use "follow" for a different object, an artist or a sale, not a lot.
- **lax.art Favourites:** deliberate, and recorded in the glossary.
- **Emails:** `watched-lot-reminder` already says "lots you watch" and uses no "watchlist" or "saved".
- **Shop:** "saved works" is Shop's own product.
- **Staff:** AML "watchlist" is sanctions screening, not saved lots.

### Tests added or updated

- `recommendation-watchlist-button.test.tsx`
- `artwork-watch-toggle.test.tsx` (Sign in to watch)
- `dashboard-fetch-errors.test.ts`
- `apps/api` `notification.factory.test.ts` (watched-lot titles)
- new `apps/worker` `worker-notification-factory.test.ts`
- `apps/account` `data-export-panel.test.tsx` (no "watchlist")

### Checks run

- `apps/web` `vitest --maxWorkers=2`: 121 files, 669 tests pass (10 skipped). Run over:
  - `components/marketing`, `sections/artwork`, `onboarding`, `lot-card`, `dashboard`;
  - `lib/watchlist`, `lib/notifications`, `lib/dashboard`;
  - the search and Watching routes.
- `apps/api` notification factory, `apps/worker` lifecycle and `apps/account` data-export tests pass.
- `turbo typecheck` passes for web, api, worker and account, with dependencies.
- `apps/web` `next build` passes.
- `biome check`.
- Guardrails: `ui-guardrails`, `web-guardrails`, `bid-public-kit`, `client-copy`, `brand-name`, `legal-names`, `compositor`, `staff-legacy-shell`, `web-barrel-imports`, `client-boundary`, `test-mocks`, `deps`, `datetime`, `e2e-tags` and `e2e-portfolio`. All pass.
- E2E needs the staging stack, so it was not run here. The specs were updated as above.

### Visual check

- What was rendered: the real `ArtworkWatchToggle` (outlined block, both states and signed-out; list action, both states) and `RecommendationWatchlistButton` (both states), with Bid web's compiled CSS.
- Where: light and dark, at 375px (touch) and 1280px.
- Results: only the words change. Nothing wraps at 375px, and the heights are unchanged (44px, and 48px for the recommendation button).
- These screenshots are not committed.

### Second review: blocker 4 and its non-blocking notes

- **Blocker 4: the settings change edited words nobody sees.** Fixed, using the first option: one name everywhere.
  - The settings row people see (`alert-matrix-copy.ts`) said "Lots you watch". It now says "Watching", the same as the inbox type label and the page.
  - The comments that name this switch also say "Watching" now: the reminder email template, `packages/domain` `watched-lot-reminder.ts`, `notification-preference-keys.ts` and the dispatcher test names.
  - The email footer shows no switch name, so nothing visible changes in email.
  - The registry labels the PR changed are unused by the UI but now agree with the shown row.
  - Test: new `alert-matrix-copy.test.ts` checks that the row is "Watching" and that no row says "watchlist" or "saved lot".
- **LAX Account export words.** Fixed.
  - `data-export-panel.tsx` says "watched lots", as in the table above.
  - The subject-export category heading in `packages/identity-contracts` is "Watching and alerts".
- **The `outlined` appearance labelled Follow / Following / Save / Saved.** Fixed: it's the outlined block on the lot page, renamed to Watch / Watching (see the table above).
- **Privacy notice "watchlist activity".** Left for legal review, as advised.
- **"Watched lot reminder" staff template label.** Staff-only, left as is.
- **The heart changes its name and is also `aria-pressed`.** Left for CSW-77 (group 8, PR 7), as noted.

#### Checks for `50eed214`

- `apps/web` `vitest` on `lib/notifications`, `dashboard/settings` and `dashboard/notifications`: 111 tests pass.
- `packages/identity-contracts`: 332 tests pass.
- `apps/api`: the reminder dispatcher and `subject-export` tests pass (213 tests, 7 skipped).
- `apps/account`: 1,088 tests pass.
- `turbo typecheck` passes for web, api, identity-contracts, email and account.
- `lint:client-copy`, `brand-name` and `deps` pass.
