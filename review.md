Verdict: FIX FIRST (recheck at b766a7e4a: findings 1-4 addressed per builder; open items below)

PR #1752 review (specs B-05..B-08, I-02, I-09, X-08/X-06/I-14).

Findings
1. HIGH apps/web/e2e/helpers/test-lot.ts:42 - every test lot is made with lot_number = 9998 in the seeded sale. The unique index lot_sale_id_lot_number_uid (packages/db/drizzle/0006_sale_and_lot.sql:105) allows one per sale. CI runs 2 workers (apps/web/playwright.config.ts:215), so two Bid spec files (maximum, anti-sniping, reserve, absentee, place-and-outbid) run at once and the second insert fails. One retry hides it only sometimes. Fix: a unique number per lot (random above 10000) or reuse none.
2. HIGH CI tier: the web Bid specs run only in e2e-stabilization.yml (Mondays 04:00 + manual); no PR gate runs them. PR checks only exercise the Account specs (account-browser-gates passed). The Bid specs have no proof of a green run. Fix: run workflow_dispatch on this branch and link the result before merge.
3. MEDIUM bid-reserve.spec.ts:36-41 - not.toContain("1850") on whole page HTML can match build hashes, ids, or inline JSON; flaky false failure. Assert on rendered text and on reservePrice keys instead.
4. MEDIUM bid-maximum.spec.ts - never asserts that a first bid of START (below price + increment) is refused, so the rule "first bid = price + increment" would pass if broken. Add a 4xx check for START and START+INCREMENT-1.
5. MEDIUM account-email-change.spec.ts - step-up only proven through the dialog. No direct call to the change endpoint with an aged sign-in expecting refusal; a UI-only gate would pass.
6. LOW account-email-verification / password-reset: single-use and expiry of links not tested (plan rows do not require it; cells say nothing false). Tampered-link check reads the DB immediately, fine for a negative.
7. LOW test-lot.ts cleanup deletes bid then lot; absentee_bid cascades (ok).

Plan-doc cells: honest; worker halves (replay, closing, password-changed, email-changed, live broadcast, backup code) are marked manual with the reason.

TimeZoneSection manifest error: not a code bug. time-zone-section.client.tsx is a proper "use client" file with a named export, imported by profile/page.tsx, unchanged by this PR; the Account stack runs a built `next start` and all account gates pass. Treat as a CI cache/build flake; re-run if it recurs.


Recheck at b766a7e4a
(a) Finding 5 (server-side refusal): feasible without the client secret. The change is a Next server action from the signed-in browser session. Record the action POST (Next-Action header, body) with page.on('request') from a successful change in a fresh throwaway person, then after ageSignIns replay it with page.request.post using the same session cookies and expect a step-up-required result with no change-email queued. If the action id is unstable across builds, capture it within the same test. Accept the builder's queue check only as a weaker interim; note it in the plan cell.
(b) Stabilization: connectivity-banner-layout.spec.ts:100 failed on main run 45653623107 (flags-off shard 2) and was flaky (passed on retry) on the PR: pre-existing. account-switching.spec.ts:480 failed in 3 PR runs (45768077651 both modes, 45773932444 rollout) with the acting-account cookie holding an organisation id instead of the person's own; it passed in green run 45771008960 and is absent from the main failures I found. Not proven caused by this PR (new lots do not touch it) but the new specs use the same buyer session and shift shard 2 membership; run account-switching alone on the branch and on main before calling it pre-existing.
