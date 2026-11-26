Verdict: SHIP

# Review of #1753: freeze the approved release head at 71d3ee707 (cutover gate G3)

Reviewed at PR head `784efd9d`, against `docs/design/bid-production-cutover.md` (#1702 branch, section 2 and section 3.1).

## 1. Head SHA and what uses it

- `git rev-parse origin/release` = `71d3ee707abf0c58024f09666ef6d885ec0c181d`. This equals the new
  `APPROVED_RELEASE_HEAD` (`packages/db/src/release-lineage-mapping.ts:14`).
- Every use reads the constant: `assertApprovedReleaseHead` (mapping.ts:139-142), the normaliser
  (`release-lineage-normaliser.ts:43`), the CLI (`scripts/normalise-release-lineage.ts`), and the
  three lineage test files. No other code, workflow or script holds the old SHA, and
  `scripts/ci/verify-cutover-readiness.mjs` does not compare heads. Nothing else needs updating.
- Normalising a database at release's last migration now passes the head check when run with
  `--release-head=71d3ee707...`. I checked the eight approved rows myself: the tags, `when` values
  and SHA-256 hashes of release `0128`–`0135` at `71d3ee707` match `APPROVED_RELEASE_ROWS` exactly.
  Release's journal ends at `0135_payment_refund_notify_skip_backlog`.

## 2. No schema change since 44be9ee8

`git diff --stat 44be9ee8 71d3ee707 -- packages/db` is empty. `APPROVED_RELEASE_ROWS` and the
fixture are rightly unchanged.

## 3. Ledger rows, checked by diff

`git log --first-parent 44be9ee8..71d3ee707` lists ten commits. #1456 already had a row, and the
nine new rows cover the other nine. `--cherry-pick --right-only` drops #1241 and #1255 as
patch-identical.

| Release | Main | Result |
| --- | --- | --- |
| #1237 b56a630e3 | #1236 ab662b625 | Same changed lines (the patch-ids differ only because the surrounding context differs) |
| #1240 7acfbd526 | #1239 9403db64e | Same changed lines |
| #1241 49326f33d | #1242 789350441 | Same patch-id |
| #1243 7d9e750b0 | #1244 c5250cc13 | Same code. Release also adds `@auction/branding` to the worker, and main's worker already depends on it. The row is accurate |
| #1247 7518baa2c | #1246 50005f465 | Same behaviour. `onFeeMismatch` and the warnings log are wired through the worker container instead of `index.ts`. The row is accurate |
| #1252 2e0f82400 | #1251 7f0e2b79f | Same behaviour: Live is disabled, the hint shows, and a saved Live sale can switch to Timed. On main the radio uses the staff-ui kit, and the Save button is hidden (not disabled) until something changes. The route test uses the `sales_manager` role instead of `auction_manager`. These are main's own differences, not gaps |
| #1255 89dd77093 | #1254 99e381abf | Same patch-id |
| #1468 71d3ee707 | #1469 7a455817c | Main does everything release does, and more: it also masks `/me/account/bids` and `/me/account/purchases`, and shows withdrawn lots as a withdrawn view. It masks before checkout pricing, and `shownPriceOrder` is used by the sale page, the list and the watchlist |
| #804 a73ece0c7 | #800, #1719 (and #821) | Re-designed. See below |

### #804: is main equivalent for finance staff?

Main covers the core of it. Every dispute becomes a `dispute_case`. An unmatched or ambiguous one
becomes `needs_allocation`, publishes `dispute_case.needs_allocation`, and emails `FINANCE_ACCESS`
staff (finance and administrator, the same people as release's `finance.read` group). The email
gives the amount, the reason, the respond-by date and a link to the LAX admin case page. Payouts are
also held, which release never did. A won dispute reverses a line only after that line's clawback
was withdrawn (`disputeLineEffect`, `packages/domain/src/dispute-case.ts:147-154`). Release-era
`payment.dispute_unmatched` events are picked up by main's `dispute-case-backfill`.

It is not strictly equivalent, and the row and the PR body say it is:

1. **P2: the ops inbox is no longer copied.** Release emails finance staff and also
   `ADMIN_EMAIL_ADDRESS` (unless that address belongs to one of them). Main emails the ops inbox
   only when there are no finance staff (`dispute-fanout.ts`, `fanoutDisputeNeedsAllocation`,
   `else if`). So an unmatched dispute stops reaching the ops inbox. Fix: copy the ops inbox the
   way release does, or have the owner confirm that finance-only is intended, and say so in the row.
2. **P3: the respond-by time and the date style.** Main sends `dueBy.slice(0, 10)`, which reads as
   `2026-12-01`. Release sent the date and time in UTC. Stripe's `due_by` is an exact moment, so
   dropping the time loses part of the deadline, and the ISO date breaks the one-date-style rule
   (`Thu 12 Nov, 04:49 GMT`). Fix on main with the shared `@auction/datetime` formatter, as a
   follow-up and not in this PR.
3. **P3: Stripe identifiers.** Main's email has no dispute ID, charge ID or Stripe dashboard link.
   It links to the LAX case page, which is arguably better.
4. **Fine:** main alerts once, when the case is first recorded. Release alerted on every unmatched
   webhook (created, updated and closed).

Fix in this PR (doc only): rewrite the #804 row's "Deliberate difference" to list points 1–3 and to
mention `dispute-case-backfill` and #821 (the Disputes queue and case page). The design cites #821.
Then change "behaviour is equivalent" in the PR body to "equivalent apart from the ops-inbox copy and
the respond-by time". This is not a blocker for the head freeze.

## 4. Process

The design (section 2, G3 row) says G3 "lands with the release freeze, so it waits for the
verification loop", and that "release is frozen from the day G3 merges". Merging freezes release from
that day: any later release hotfix moves the head again (promotion checklist step 1). The
orchestrator should merge it knowing that.

## 5. CI

`gh pr checks 1753`: 37 passed. Still pending: `home-lighthouse` and
`shop-v1-phase-smoke (admin-routes)`. The browser gates were skipped because the PR has no front-end
changes. The `test` job passed (job 139719545891). `@auction/db:test` was a turbo **cache miss**,
so it ran for real. `src/release-to-main-upgrade.integration.test.ts` ran 3 tests and all passed
(8.1 s, not skipped), and so did the release-lineage mapping (13), normaliser (4), normalisation (12)
and adoption (6) tests.
