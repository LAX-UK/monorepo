# Review: #1724 — live two-bidder journey (R-BJ1, R-BJ2, R-BJ3, R-BJ5)

## Summary

The PR adds `apps/web/e2e/bid-live-two-bidders.spec.ts` (`@journey`) and updates the plan rows. The spec copies a seeded lot for its own use, then has the seeded client and buyer bid through `/api/bff/bids` while a signed-out browser records the lot page's websocket frames.

- **R-BJ1/R-BJ2** (no maximum or ids in frames or in the rival's response) is solid. The live price check is real (£1,100 is not on the page before the bid), and the leak check would catch a `maxAutoBid` field.
- **R-BJ3** is correctly `fixme`'d. Un-fixme'd, it fails on main (the plain-bid bidder takes the lead) and passes with #1718 merged in.
- **R-BJ5 passes for the wrong reason.** The "raise" is refused with a 400, so the tie it is meant to test never happens. When the raise is made valid, the test **fails on main**: the R-BJ5 defect is still open and #1718 fixes it. The plan row's "(written, passes)" is therefore wrong.

## Findings

1. **R-BJ5's raise is rejected, so the test never creates the tie** — `apps/web/e2e/bid-live-two-bidders.spec.ts:227-229`
   - *Failure scenario:* after the second bidder's maximum of £2,000, the price is £1,600. The first bidder's raise is `bid(first, lotId, FIRST_MAX + INCREMENT /* 1600 */, 2000)`, and the API answers **400** `{"error":"Bid must be at least 1700.00","code":"amount_invalid"}`. The assertion is only `toBeLessThan(500)`, so it passes, the leader is still the second bidder, and the test is green without testing anything. Any tie-break regression would go unnoticed.
   - *Fix:* bid a valid amount and require success: `bid(first, lotId, FIRST_MAX + 2 * INCREMENT, FIRST_MAX + 500)` with `expect(raised.status, raised.text).toBe(201)`. Deriving the amount from the lot's current price plus the increment would be more robust than hard-coding it.

2. **With a valid raise, R-BJ5 fails on main: it needs a `fixme` naming #1718, and the plan row is wrong** — `apps/web/e2e/bid-live-two-bidders.spec.ts:214-231`, `docs/design/bid-auth-e2e-test-plan.md:606`
   - *Failure scenario:* with the raise at £1,700 (201), `leader()` on main returns the first bidder, who raised later (`Expected …0014`, `Received …0003`). This is the "earlier maximum counts from the first bid, not the raise" defect. #1718 fixes it with `bid.max_auto_bid_set_at` and the `ceilingSetAt` tie-break, and has the same scenario in its integration test ("a maximum raised to match a rival counts from the raise, not the first bid"). With main + #1718 + #1720 built locally, the corrected test passes.
   - *Fix:* add `test.fixme(true, "R-BJ5: a maximum raised to match a rival still counts from its first bid; fixed by #1718")` with the same "remove when it lands" comment R-BJ3 has. Change the plan row R-BJ5 from "(written, passes)" to "(written; `fixme` until #1718 merges)", and update the G-A summary line at about line 820 to match.

## Nits

- Line 203: the R-BJ3 `fixme` names the finding but not the PR that fixes it. Adding "fixed by #1718" to the message and the comment makes the un-fixme obvious. Verified: with #1718 merged locally, R-BJ3 passes un-fixme'd.
- Lines 172 and 185: `not.toContain(String(FIRST_MAX))` is a substring check on JSON that contains UUIDs, millisecond timestamps and ISO times. The text "1500" can appear by chance (for example in a UUID or epoch-ms value) and fail the test spuriously. Prefer parsing the frames and response and asserting that no numeric or amount field equals `1500`/`"1500.00"`, together with the existing key-name regex.
- Line 209: R-BJ3 accepts any status below 500 for the plain bid. On main it is 201. Asserting `201` (the bid is accepted, it just does not lead) makes the intent explicit. The plan's "`bidder@` is told they were outbid" is not asserted; either note it as manual or check the response's `isWinning === false`.
- `withTestLot` (line 29) cleans up `bid` and `lot` only. It ran clean here (no leftover lot, and no FK errors on delete with the bids placed). If a future product change writes rows with a lot FK on bid (notifications, watchlist), the `delete from lot` will throw in `finally` and hide the real failure. Consider a short comment or wrapping the cleanup so it reports both errors.
- The header comment lists "B-03 to B-08". The plan summary correctly says those stay manual through the UI, so trimming the header would avoid overclaiming.

## Checked and correct

- Test data is isolated: a fresh copy of `ORGANISATION_JOURNEY_IDS.lotForOwner` with a random id per test, removed in `finally`. After the runs there was no `E2E live bidding lot` and no `lot_number = 9999` row left behind.
- No fixed sleeps. Waits are web-first `expect(...).toBeVisible({ timeout })` and the websocket `framereceived` listener is registered before `goto`.
- Bids go through the same BFF route and headers as the lot page (`origin`, `idempotency-key`), using the seeded saved sessions (`client`, `buyer`). The watcher uses an explicit empty storage state.
- The live step is not vacuous. Before the first bid the signed-out price block reads "Starting bid | £1,000 | No bids yet | … | Sign in to bid", and `£1,100` occurs 0 times.
- R-BJ3 un-fixme'd on main fails as the `fixme` says, and with #1718 merged in it passes.
- `@journey` tag. The spec routes to `public-chromium` only (`check-e2e-project-routing` ok), so it runs in the weekly `e2e-stabilization.yml`, which starts `apps/ws` as the header says. It is not in the PR gate, as intended for `@journey`.
- Seeded `@lax.bid` accounts only. No Stripe calls.

## Commands run

Seeded local stack as in `e2e-stabilization.yml` (api, auth-app, web, ws on ports 3000-3003; `db:seed:local`; `prepare-e2e-auth-states.mjs`; `PLAYWRIGHT_AUTH_PREPARED=1`).

- `playwright test e2e/bid-live-two-bidders.spec.ts --no-deps --workers=1 --trace off` → 2 passed, 1 skipped (R-BJ3 fixme)
- Temporary local copies of the spec (deleted afterwards, nothing committed):
  - logging R-BJ5's raise → 400 `amount_invalid` (finding 1)
  - R-BJ5 with a valid £1,700 raise on main → fails, the later raise leads (finding 2)
  - R-BJ3 un-fixme'd on main → fails (leader is the plain bidder)
  - price block text before the first bid → no `£1,100`
- Local throwaway build of main + #1718 + #1720 (api and web, migration 0418 applied, never pushed): R-BJ1/2, R-BJ3 un-fixme'd and R-BJ5 corrected → 4 of 4 passed (together with R-PS1)
- `pnpm check:e2e-tags` (tags and project routing) → ok
- `pnpm check:e2e-portfolio` → ok
- `pnpm typecheck` → ok
- `biome check e2e/bid-live-two-bidders.spec.ts` → ok

Verdict: FIX FIRST

## Fixes after review

- Finding 1: the R-BJ5 raise is now `FIRST_MAX + 2 * INCREMENT` (1,700) with a maximum of 2,000, and the test requires a 201, so the tie is really created.
- Finding 2: R-BJ5 is `test.fixme` with "fixed by #1718" and a "remove when it merges" comment; plan row R-BJ5 and the G-A summary line now say "`fixme` until #1718 merges". R-BJ3 stays `fixme` and now names #1718 too. Both were run un-fixme'd on a temporary copy against main and fail at the lead assertion, as expected (copy deleted).
- Nits: the leak checks use a whole-amount match (not a substring) so ids and timestamps cannot trip them; R-BJ3's plain bid must answer 201; the "outbid message" part of the plan row is marked manual (the response flag turned out to read `false` even on main, so it is not a reliable check); `withTestLot` reports a cleanup error beside the test's own failure instead of replacing it; the header no longer lists B-03 to B-08.
- Checked locally on the seeded stack: the spec gives 1 passed, 2 skipped (the two `fixme`s), twice in a row; `check:e2e-tags`, `tsc --noEmit` and `biome check` clean; no leftover test lot afterwards.

## Final recheck

Checked only findings 1 and 2, the nits and the "Fixes after review" section, at `1db99871` (merge base `5f544eb2`). Seeded local stack built as in `e2e-stabilization.yml` (flags off, `apps/ws` running), with sessions from `prepare-e2e-auth-states.mjs` and `PLAYWRIGHT_AUTH_PREPARED=1`.

- **Finding 1 is fixed.** The R-BJ5 raise is `FIRST_MAX + 2 * INCREMENT` (1,700) with a maximum of 2,000, and the test now requires 201. On a temporary copy with both `fixme`s removed (deleted afterwards), the raise got 201 and the test failed only at the final `leader()` check (line 264: expected the second bidder `…14`, got `…03`). So the tie really happens.
- **Finding 2 is fixed.** R-BJ5 is `test.fixme` with "fixed by #1718" and a "remove this line when it merges" comment. On the same copy, R-BJ3's plain bid answered 201 and the test failed only at its lead check (line 236). Both now fail for the product reason and not for a test fault. Plan row R-BJ5 and the G-A summary line both say "`fixme` until #1718 merges", and the R-BJ3 row and its `fixme` name #1718 as well.
- Nits:
  - `mentionsAmount` matches whole amounts only. A hyphen or a word character before the amount (a UUID part, epoch digits) rules it out, and so do digits after it, so ids and timestamps can no longer trip the check, while `1500`, `1500.00` and `"1500.00"` still match.
  - R-BJ3's plain bid must answer 201, and the plan row marks the outbid message as manual.
  - `withTestLot` keeps the test's own error and logs a cleanup error beside it.
  - The header no longer claims B-03 to B-08.
- `playwright test e2e/bid-live-two-bidders.spec.ts --no-deps --workers=1 --trace off`: 1 passed and 2 skipped (the two `fixme`s), twice in a row. No `lot_number = 9999` test lot was left behind after the runs, including after the failing temporary copy.
- `pnpm lint:e2e-tags` (tags and project routing): ok. `tsc -p apps/web/tsconfig.json --noEmit`: ok.

Nothing remains from the review. R-BJ3 and R-BJ5 stay `fixme` until #1718 merges, as intended.

Verdict: SHIP

## Fixes after final recheck

- The recheck left nothing open, but #1718 has since merged. `origin/main` is merged into the branch (normal merge) and the R-BJ3 `test.fixme` is removed, so the test runs. Plan row R-BJ3 and the G-A summary line now say it runs since #1718 merged.
- R-BJ5 keeps its `fixme`: it was not part of this change and still names #1718, so it can be removed in a follow-up.
- Seeded local stack (as in `e2e-stabilization.yml`, flags off): `bid-live-two-bidders.spec.ts` with `--no-deps --workers=1 --trace off` gave 2 passed, 1 skipped (R-BJ5), twice in a row.
