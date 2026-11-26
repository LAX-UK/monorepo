Verdict: FIX FIRST

# Review: #1749 review follow-ups (26 Nov)

CI green. The repository integration test ran on Postgres in the `test` job
(`drizzle-absentee-bid.repository.integration.test.ts`, 8 tests passed, none skipped). No stray
edits found (no leftover `ONLINE_BIDDER`, no debug lines; static checks pass).

## Must fix

1. P2 `packages/bidding-runtime/src/absentee-bid.service.ts:318` with
   `packages/persistence/src/repositories/drizzle-absentee-bid.repository.ts` (OPEN_STATUSES).
   The race is still there, and one ordering is now worse. Replay B reads the price before it
   claims, and calls `markLost` on a row that replay A has claimed (`executing`) and just bid.
   `executing` is allowed, so the row becomes `lost`; A's `markExecuted` is then blocked, so the
   placed bid is never linked (`executedBidId` empty, row reads "lost"). Before this PR A's
   `markExecuted` overwrote it. Fix: the pre-claim "maximum below next bid" path may settle only a
   `scheduled` row (give `markLost` an allowed-from status, or claim first and then check the
   price); keep `executing` for the claimant and lease expiry only. Add a test: claim, then
   pre-claim markLost, then markExecuted, and expect `executed`.

## Checked, fine

- Idempotency: the per-attempt key is reused on retry and sent as `Idempotency-Key`; the server's
  durable placement key returns the same own bid.
- Copy: "Maximum set at £X. You're outbid: the lot is at £Y." is plain, uses money formatting and
  a warning toast. Only shown when the server says `outbid` with a price.
- Privacy: `bidderName` is added only in the `auction.manage` branch of `listBidsForPublicApi` and
  in the scheduled-maximums read, which is already `auction.manage` only. The public projection
  never gets it. Responses with a signed-in user get no public cache header, and
  `getServerLotBids` is cached per request only (React `cache`), so nothing is shared with public
  reads.
- Client link only with `USERS_DIRECTORY_ACCESS`; name shown as text otherwise.
- Sealed ended-lot test on a non-staff `/bids` read is meaningful.

## Final recheck (28d598e99)

Verdict: SHIP

- The P2 is closed. The check made before a replay claims a row (`absentee-bid.service.ts:319`)
  now settles only `scheduled` rows, so it can no longer overwrite a row another replay holds. The
  new integration test runs claim, then the early `markLost`, then `markExecuted`, and expects
  `executed` with the bid linked. CI green.
- Other callers: `settleRefused` (`:355`, `:358`) runs only after a successful claim. Lease expiry
  (`:71`) settles `executing` rows only after the 15-minute lease ran out and no bid exists under
  the placement key; it was there before this PR and is acceptable. The `invalid_max` void (`:307`)
  happens before any claim, and such a row can never be claimed. There are no other callers of
  `markVoided`/`markLost`.
- No regressions seen in the four changed files.
