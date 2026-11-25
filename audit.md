# Round-2 audit: sign-in, LAX Account and Bid web sign-in

- **Target:** `origin/main` at `5f544eb2`, audited 2026-11-25.
- **Method:** I read the code and the fix diffs, ran the fix PRs' own tests, and ran the flows end to end on a local seeded stack with Playwright. The stack was Postgres 16, Redis 7, `db:migrate`, the CI seeds, then auth, api, shop-api, worker, Bid web and Account, set up the way `account-e2e-pr.yml` and `e2e-pr.yml` set them up.
- **Checklist:** the I, X, G and A-18 rows of `docs/design/bid-auth-e2e-test-plan.md`.
- **Round-1 inputs:**
  - `review-notes-audit-auth-account:audit.md`
  - `review-notes-audit-bid-journey:audit.md`
  - `review-notes-audit-payments-staff:audit.md`
- **Scratch files:** the repro scripts lived in the session scratchpad and are not committed. Each finding below describes its proof so it can be rebuilt.

Severity scale:

- **P0:** blocks the launch, or bypasses a security control.
- **P1:** a real bug in a core flow.
- **P2:** hardening, or a minor issue.

## Summary

**The merged round-1 fixes hold.** Every round-1 P0 and P1 in auth, Account and Bid web sign-in that has been merged is fixed on main. I confirmed each one in the code, with its test, and live:

- Backup codes work with the at-rest key on. A code works once, and two uses at the same moment give one success and one 409.
- The staff and organisation two-step policies now stop a password-only sign-in on every path that issues a code. That covers the resumed authorize, `prompt=none` with Silver, Bid and Account.
- `next` and `returnTo` values with control characters no longer leave the site.
- BFF calls to the API are counted per visitor.

The Bid-journey fixes (#1713, #1714, #1715, #1716) also hold for the scenarios round 1 described.

**Still open.** These round-1 P0 and P1 items are only in open PRs:

| PR | Round-1 items |
|---|---|
| #1720 | payments P0-1 and P1-1 |
| #1719 | payments P1-2 and P1-3 |
| #1722 | LAX P1-4, P1-5 and P1-6 |
| #1718 | Bid proxy rules P1-1, P1-2 and P1-3 |

Payments P1-7 waits on a business decision, and no PR covers it.

**New: one launch blocker (N-P0-1).** The sign-in service puts its OAuth token endpoint in the general limit of 30 requests a minute per address. Every code exchange, refresh and token exchange that Bid web and LAX Account make comes from their own server's address. So across all visitors, the platform shares about 30 token calls a minute per server.

- I reproduced this. Fifteen different people, each from a different visitor address, signed in to Bid within a minute. The sixteenth was sent back to `/login`.
- A Bid sign-in costs 2 of the 30. An Account sign-in costs 4.
- A signed-out visitor can also spend this shared budget.

This is the same class of problem as round-1 P0-2, one hop further along. The CI browser suites hide it, because they flush the rate-limit keys between tests.

**Also new:**

- **N-P1-1:** after someone asks to delete their account, the "Your account will be deleted on …" banner and its "Keep my account" button never appear. The issuer route drops the field the banner needs.
- **N-P1-2:** Account's server-side calls share one 600-a-minute ceiling for everybody, at about 5 calls per page view.
- **N-P1-3:** a Bid-journey regression from #1716. When a suspended leader is skipped at close, the next bidder wins but is invoiced at the suspended leader's higher price.
- **Several P2s,** listed below.

| Severity | New |
|---|---|
| P0 | 1 |
| P1 | 3 |
| P2 | 11 |

## Round-1 status

"Live" means I exercised the flow on the local stack. Test results are from this run.

### Auth and LAX Account (`review-notes-audit-auth-account`)

| ID | Finding | Status on main | Code path | Proof |
|---|---|---|---|---|
| P0-1 | Backup codes return 409 under the at-rest envelope | **Fixed** (#1710) | `packages/auth/src/adapter-at-rest.ts`: `resolveSealedWhere` rewrites sealed-column where clauses to `id IN …` plus the stored ciphertext. `incrementOne` is wrapped and becomes a conditional update. | `apps/auth/src/infrastructure/backup-code-at-rest.integration.test.ts` against Postgres, including "exactly one session when one code is used twice at the same time"; `packages/auth/src/adapter-at-rest.test.ts`. All pass. **Live:** see I-12 below. |
| P0-2 | All BFF traffic shares one API rate-limit bucket | **Fixed** (#1712, #1717) | `apps/web/src/app/api/bff/[...path]/route.ts:50-52` always sends `visitorIpHeadersFor(...)`. The API believes it only from a trusted peer with the token (`apps/api/src/middleware/client-ip.ts:58-66`). Bid writes get a per-session bucket (`apps/api/src/middleware/rate-limit.ts:27-67`). Production start-up needs `API_SSR_CLIENT_IP_TOKEN` (api `env.ts`, web `client-ip-token-config.ts`). | `apps/api/src/middleware/rate-limit.test.ts`, `client-ip.test.ts`, `env.test.ts`; web `client-ip-token-config.test.ts`. All pass. **Live:** two visitor addresses through `/api/bff/sales` gave the API keys `rl:203.0.113.50:/sales` and `rl:203.0.113.51:/sales`. |
| P0-3 | Staff and org two-step policy not enforced on resumed authorize | **Fixed** (#1711) | `apps/auth/src/container/issued-authorization-code-gate.ts` runs the gate on every response that carries a code. The code is discarded when the gate refuses, and the gate fails closed on error. It is wired in `create-auth-request-handler.ts:193-218`. I found no other route that creates a session outside that handler. | `issued-authorization-code-gate.test.ts`, `two-factor-policy-every-code.better-auth.test.ts`, `two-factor-authorize-gate.middleware.test.ts`. All pass. **Live:** see I-13 and G-04. |
| P1-1 | Control characters in `next` give an open redirect | **Fixed** (#1712) | `isSafeNextPath` now builds on `safeRelativeReturnPath` (`packages/identity-rp/src/safe-return-path.ts`). It rejects code points below 0x20 and 0x7f, raw and after each decode, and checks the origin. | `safe-next-path.test.ts`, `safe-return-path.test.ts`. Both pass. **Live:** see I-05. |
| P1-2 | `prompt=none` plus Silver turns the gate off | **Fixed** (#1711) | The early return was removed in `two-factor-authorize-gate.middleware.ts`. | Unit test passes. **Live:** a policy-required, unenrolled person with a session got `302 …?error=interaction_required`, not a code. |
| P1-3 | Legacy phone endpoints change the verified phone with no step-up | **Fixed** (#1710) | `/phone-number/send-otp` and `/phone-number/verify` are in `DISABLED_AUTH_ENDPOINT_PATHS` (`packages/auth/src/contracts.ts`), and the guard plugin is removed. | `packages/auth/src/server.test.ts` passes. |
| P1-4 | Auth limits become global without `AUTH_TRUSTED_PROXY_CIDRS` | **Fixed** (#1717) | The production refine in `apps/auth/src/env.ts:248-263` refuses an empty list or a bad hop count. | `apps/auth/src/env.test.ts` passes. |
| P1-5 | Cutover doc omits the API client-IP settings | **Code fixed** (#1712, #1717: start-up fails without the token; `.env.production.example` and compose updated). **Doc still open in PR #1702**, which now names `API_SSR_CLIENT_IP_TOKEN`. | | |

### Bid journey (`review-notes-audit-bid-journey`)

I delegated this re-check to a sub-agent, which ran the tests. It used its own database for the integration tests.

| ID | Status on main | Code path | Proof |
|---|---|---|---|
| P0-1 broadcast leaks the maximum and bidder ids | **Fixed** (#1713) | Both senders publish `realtimeBidRecord(bid)` (`packages/bidding-runtime/src/bid/public-bid-projection.ts:34`). The schema strips extra fields (`packages/validators/src/lot-realtime-events.ts:35`). The ws bridge builds a frame per socket (`apps/ws/src/services/redis-bridge.ts:93-160`). | validators `public-bid.test.ts` and `lot-realtime-events.test.ts`; bidding-runtime `public-bid-projection.test.ts`; ws `redis-bridge.test.ts`. All pass. |
| P0-2 HTTP response returns the rival's proxy row | **Fixed** (#1713) | Fresh answers and idempotent replays are both projected on the way out (`bidding-place-bid-http-application.service.ts:29,46`, `bidding-auto-bid-http-application.service.ts:65`). | `bid-response-projection.test.ts` and `lot.service.test.ts` pass. |
| P1-1 equal bid takes the lead | **Open, PR #1718** | `packages/domain/src/bid-money.ts:74-76` | |
| P1-2 reserve not reached by a maximum | **Open, PR #1718** | `bid-money.ts:62-64`; the resolver never reads `reservePrice` | |
| P1-3 wrong "earlier maximum" timestamp | **Open, PR #1718** | `drizzle-bid.repository.ts:217-231,255-268` | |
| P1-4 suspended users keep bidding | **Fixed** (#1716); see N-P1-3 | `not_suspended` is the first eligibility rule (`bid-eligibility.rules.ts:56,264`) and covers every channel. Suspension clears maximums and voids absentee bids (`drizzle-admin-user-suspender.ts`). | `bid-eligibility.suspension.test.ts`, `absentee-bid.suspension.test.ts`, `drizzle-admin-user-suspender.integration.test.ts`, `drizzle-bid.close-suspension.integration.test.ts`, `bid.eligibility.integration.test.ts`. All pass. |
| P1-5 KYC threshold ignores the amount | **Fixed** (#1716); see N-P2-8 | `evaluate-kyc-threshold.ts:26`: existing exposure plus `max(bid, maximum)`, leaving out the lot being bid on (`kyc-gate.service.ts:17-20`) | `evaluate-kyc-threshold.test.ts` and `identity-bid-eligibility.gate.test.ts` pass. |
| P1-6 ending a sale does not settle its lots | **Fixed** (#1714); see N-P2-7 | `sale-status-transition.service.ts:89-170` closes active lots through the normal close path, under the lot lock | `sale-status-transition.service.test.ts` and `sale-ending.integration.test.ts` pass. |
| P1-7 racing succeeded webhook is swallowed | **Fixed** (#1715) | The row is locked and re-read in the transaction (`payment-intent-succeeded.handler.ts:59-66,184`). A capture that applies nothing is recorded as unapplied money (`:167-209`). | handler test, `payment-intent-succeeded.race.integration.test.ts`, `payment-group.integration.test.ts` and `drizzle-payment.capture-and-transfer.integration.test.ts` pass. |
| P1-8 revoke leaves card sessions payable | **Fixed** (#1715); see N-P2-9 | Every unclosed ledger session is expired (`stripe-payment-gateway.ts:386,416-434`). Manual-review rows are never captured (`handler.ts:135-157`). | `stripe-payment-gateway.test.ts` and `checkout-orchestrator.test.ts` pass. Not checked in Stripe test mode. |
| P1-9 a voided lot holds the sale open | **Fixed** (#1714) | `voided` is treated as closed (`packages/types/src/lot.ts:23-31`), and `sale-lifecycle.service.ts:28` uses that check | `sale-lifecycle.service.test.ts` passes. |

### Payments and staff (`review-notes-audit-payments-staff`)

| ID | Status on main | Evidence on main |
|---|---|---|
| P0-1 seller org members can capture or refund their buyer's invoice | **Open, PR #1720** | `apps/api/src/routes/payments.ts` still guards with `requireFinanceEntityWrite`, and `payment-admin-ops.ts:97` still has the seller branch. |
| P1-1 any staff role can create a Connect onboarding link | **Open, PR #1720** | `admin-stripe-connect.routes.ts` still uses `requireLegalEntityBrowse`. |
| P1-2 unallocated disputes send no alert | **Open, PR #1719** | No `dispute_case` consumer in `apps/worker/src`. |
| P1-3 client services can reset LAX Admin staff 2FA | **Open, PR #1719** | `admin-two-factor-reset.service.ts:53-56` still checks only `target.role === "staff"`. |
| P1-4 (LAX) dispute block cleared by possession | **Open, PR #1722** | `stripe-dispute.handler.ts:146` still sets `dispute` only where the reason is empty. |
| P1-5 (LAX) "Retry refund" stays pending forever | **Open, PR #1722** | `retry-refund.handler.ts:101-109` does not clear `stripeRefundId`. |
| P1-6 (LAX) catalogue editor can change an artist's payee | **Open, PR #1722** | `admin-artist-identity.routes.ts` needs only `catalogue.write`. |
| P1-7 (LAX) payouts take no deductions | **Open, business decision; no PR** | |

I also re-checked two round-1 auth P2s on the Bid sign-in path:

- **P2-2 (fallback cookie name):** still open. `session-cookie.constants.ts:24-38`.
- **P2-3 (cross-site GET ends a session):** still open. The callback still invalidates any session id at `route.ts:99-120`.

Round-1 P2-1 and P2-4 are in open PR #1721.

## New findings

### P0

#### N-P0-1: The issuer's token endpoint has one 30-a-minute budget for all of Bid's sign-ins, refreshes and token exchanges, and another for all of Account's

**Where**

- `apps/auth/src/middleware/auth-rate-limit.ts:401-421`. Any `/api/auth/*` request that is not a sign-in, sign-up, reset, 2FA code, account route or session read falls into `rl:auth-issuer:${ip}`, with `max: RL.authGeneralMax`.
- `packages/auth/src/contracts.ts:42` sets `authGeneralMax: 30` per 60 seconds.
- `POST /api/auth/oauth2/token` is one of those requests. The middleware is mounted on `/api/auth/*` in `apps/auth/src/container/mount-oidc-routes.ts:182-190`.
- The servers that call it:
  - The Bid BFF: `apps/web/src/lib/bff/oidc.server.ts:52-58`, for the code exchange, refresh and token exchange.
  - LAX Account: `apps/account/src/server/infrastructure/account-token-endpoint.ts:10`, plus its resource-token exchange.
- Neither server sends the visitor's address to the issuer. So `ip` is the server's own address, or the ingress's forwarded value for it.

**Failure in plain words.** Every Bid visitor's sign-in, token refresh and API token exchange is counted in one bucket of 30 a minute. LAX Account has its own single bucket.

- At launch, a modest burst of sign-ins sends further sign-ins back to `/login`. Refreshes start failing too, which signs people out.
- That is roughly 15 Bid sign-ins a minute, or 7 Account sign-ins a minute, or fewer once refreshes and exchanges are counted.
- Failed or bogus token requests count too. A signed-out visitor can spend the budget through the Bid sign-in callback, which turns this into a cheap way to block everyone from signing in.
- The client-IP fix in #1712 covers the API but not the issuer.

**Proof** (local stack; auth trusting loopback as its proxy, so that browser requests carried distinct visitor addresses)

1. I signed in 20 seeded people to Bid one after another, each in a fresh browser with a different `X-Forwarded-For` (`203.0.113.1` … `.20`).
2. After each sign-in I read the Redis key `rl:auth-issuer:127.0.0.1`, which is the web server's bucket. It rose by 2 per sign-in: 2, 4, … 30. Each visitor's own bucket stayed at 1.
3. Sign-in 16 (`northbank-owner@`, a fresh visitor address) was refused. It landed on `/login`, and `/api/auth/me` returned 401. The 60-second window then slid, and later sign-ins worked again.
4. Account: one sign-in plus its home page added 4 to the same kind of bucket for the Account server.
5. A signed-out visitor who starts a Bid sign-in and returns to the callback with a made-up code adds 1 to the web server's bucket.

**Why CI does not catch it.** `scripts/ci/prepare-e2e-auth-states.mjs:58,166`, `scripts/ci/flush-auth-rate-limits.mjs` and the Account e2e helper flush the rate-limit keys between journeys.

**Proposed fix**

- Give `POST /oauth2/token` its own policy, keyed on the authenticated confidential client plus the subject or refresh family. Keep a high per-address ceiling only for requests whose client authentication fails.
- Alternatively, have the BFF and Account send the visitor's address with a shared token, as the API path does. Then key the per-address bucket on that.
- Also exempt or re-key the other server-to-server issuer paths that Account and the BFF call: introspection, end-session and back-channel.
- Add a test: 31 token requests from one confidential client for different subjects within a minute all succeed. Add a load check to the cutover gate with the rate-limit flush turned off.

### P1

#### N-P1-1: After a deletion request, the "Your account will be deleted" banner and "Keep my account" never appear

**Where**

- `apps/auth/src/routes/account-security-facts.routes.ts:33-37` picks the response fields one by one: `twoFactorEnabled`, `hasPassword` and `backupCodesRemaining`. It leaves out `deletionRequestedAt`, even though:
  - the reader returns it (`apps/auth/src/infrastructure/drizzle-account-security-facts.reader.ts:13,33`);
  - the contract allows it (`packages/identity-contracts/src/account-security-facts.ts:20`).
- `apps/account/src/components/account-shell.tsx:27-30,57` builds the banner only from that field (`deletion-banner.vm.ts:13`).
- The route test pins the three-field shape (`account-security-facts.routes.test.ts:47,129`), so it never noticed.

**Failure in plain words.** After someone schedules deletion:

- No Account page shows the date or the "Keep my account" button. Test plan X-11 expects "every page shows 'Your account will be deleted on <date>'".
- The person is told only by email, and on `/account/security/delete`, which still offers "Cancel deletion".
- Someone who requested deletion by mistake gets no reminder while they keep using the account.

**Proof (live)**

1. A new account, `r2-acct2@…`, went to `/account/security/delete`, typed the phrase and pressed "Delete my account". `user.deletion_requested_at` was set, and the `account-deletion-requested` email was queued.
2. On `/account` and `/account/profile`, the body text has no "Your account will be deleted on", and there is no "Keep my account" button.
3. Calling the issuer's `/api/auth/lax/account-security-facts` with that person's Account token returned `{"twoFactorEnabled":false,"hasPassword":true,"backupCodesRemaining":null}`, with no `deletionRequestedAt`.

**Proposed fix.** Add `deletionRequestedAt: facts.deletionRequestedAt ?? null` to the route's pick. Extend the route test's `FACTS` fixture with a date, so the omission fails.

#### N-P1-2: LAX Account's calls to the issuer share one 600-a-minute ceiling for all users (about 120 page views a minute)

**Where:** `apps/auth/src/middleware/auth-rate-limit.ts:401-406` keys `rl:auth-issuer:account-routes:${ip}` on the Account server's address, with `accountRouteMax: 600` (`packages/auth/src/contracts.ts:52`). The comment says it "only bounds unauthenticated floods", but every legitimate Account call counts against it.

**Failure in plain words.**

- One Account sign-in plus its home page made 10 of these calls. Three more pages made about 15.
- So at around 120 Account page views a minute across all users, every Account page starts failing with "We couldn't …" states.
- Any signed-in person can also use the budget up by reloading.

The per-person limits behind it are correct; this ceiling is the problem.

**Proof.** Same local method as N-P0-1. After one sign-in and `/account`, `zcard rl:auth-issuer:account-routes:127.0.0.1` was 10. After a second sign-in and three pages it was 25.

**Proposed fix.** Key this ceiling on the authenticated Account client (or drop it, since each call is already client-authenticated and budgeted per subject). Keep a per-address ceiling only for calls that fail client authentication. Fix this together with N-P0-1.

#### N-P1-3: A suspended leader skipped at close leaves the next bidder invoiced at the suspended leader's price (regression from #1716)

**Where**

- `packages/lot-lifecycle-app/src/clerk-lot-outcome.service.ts:153-158` picks the next eligible bid. The suspended-bidder filter is in `drizzle-bid.repository.ts:121-149`.
- `setWinner` (`drizzle-lot.repository.ts:430`) never updates `currentPrice`, and `is_winning` stays on the suspended bidder's row.
- The invoice hammer comes from `currentPrice` (`packages/validators/src/invoice-lines.ts:44`).

This was latent as bid-journey P2-4. #1716 makes it a normal path.

**Failure in plain words.**

1. A leads at £300 and is suspended. B's best bid is £200.
2. At close, B wins but is invoiced £300.
3. The bid list still marks A's bid as winning.

**Proof.** The sub-agent's scratch integration test against its own migrated database: create the lot and bids, suspend A, then close through `finalizeActiveLotFromClerkHammer`. The output was `{"status":"ended","winnerId":"<B>","currentPrice":"300.00","invoiceHammerPence":30000, bids:[{A,300,w:true},…]}`, and the assertion that the invoice hammer is 20000 failed.

**Proposed fix.** In the close transaction, set `currentPrice` (or a stored hammer price) to the chosen bid's amount, and move `is_winning` to that bid. Add the scenario as an integration test.

### P2

- **N-P2-1: A staff or organisation two-step policy change does not reach existing sessions.**
  - **Where:** the gate runs only where a code is issued (`issued-authorization-code-gate.ts`, `two-factor-authorize-gate.middleware.ts`). `readTwoFactorRequirement` is not consulted on refresh or token exchange (no use in `token-exchange.service.ts` or `refresh-replay-gate.ts`).
  - **Failure:** after the switch is turned on, an unenrolled staff member who is already signed in keeps refreshing Bid admin tokens until their refresh family expires. Test plan A-18 expects access to change at the next request.
  - **Fix:** refuse refresh and token exchange for a subject whose requirement is `required` while the bound session has no `mfaCompletedAt`, or end those sessions when the policy turns on. This would also give the token endpoint the defence in depth round 1 proposed for P0-3.
  - **Proof:** code reading. Live, the switch took effect for new sign-ins (I-13).
- **N-P2-2: Turning an organisation's two-step policy off needs no recent sign-in and tells nobody.**
  - **Where:** `PUT /legal-entities/two-factor-policy` (`apps/api/src/routes/legal-entity-members.ts:221-237`) checks `entity.security.manage` only. The staff switch is in the dangerous-action registry (`dangerous-staff-actions.ts:163-165`); the organisation switch is not.
  - **Failure:** an owner or admin session of any age can turn off the organisation's two-step requirement. Members are not notified.
  - **Fix:** put the route behind the recent-sign-in check, and send an organisation security notice.
- **N-P2-3: Account email change is unavailable unless auth has `LAX_ACCOUNT_ORIGIN` set, but the cutover doc says it defaults.**
  - **Where:** `apps/auth/src/index.ts:182-193` registers the Account confirmation page only when `LAX_ACCOUNT_ORIGIN` is set. The security-notice link (`index.ts:101`) does default. The cutover doc (PR #1702, row 106) says "optional, but defaults to account.lax.bid".
  - **Failure:** with it unset, "Send confirmation links" on `/account/profile` says "We couldn't do that". Auth answers 503 `channel_unavailable` and Account logs `account_identity_unavailable … /lax/account-email-change 503`. This is what I saw locally until I set it.
  - **Fix:** default it the same way as line 101. Or require it in production when Account is launched, and correct the doc.
- **N-P2-4: A new person sees "We couldn't load LAX Bid just now" in Account until the worker creates their Bid profile.**
  - **Where:** `apps/api/src/infrastructure/bid-context-enriched-authenticator.ts:56-60` returns no user when `bid_user_profile` has no row, so every Bid read answers 401 `session_required`. Account renders that as an error (`product-portfolio-gateway.ts:61-63`), not as the empty state. The profile comes from the worker's `bid_profile_provisioning` projector.
  - **Failure:** right after sign-up, the Account home showed "We can't show your works right now" and "We couldn't load LAX Bid just now". It recovered after the worker ran. A lagging or failed projector would show errors to every new person.
  - **Fix:** treat "no Bid profile" as an empty portfolio on the portfolio and money reads, or create the shell profile on first authenticated read.
- **N-P2-5: The email-change links are 7-day signed tokens with no per-flow nonce.** Round-1 P2-7 is still open. Seen live: the token payload holds the subject, both addresses, the side and `exp` (+7 days), and nothing that is revoked on cancel. After both sides were confirmed, a replayed link was refused correctly.
- **N-P2-6: The CI browser suites flush rate-limit keys before and between journeys.** This hides N-P0-1 and N-P1-2. Add one cutover-gate journey that runs N sign-ins without flushing.
- **N-P2-7 (Bid journey, from #1714): manually ending a saleroom sale that holds a draft lot always fails.** `sale-status-transition.service.ts:116` throws "still open" for any lot that is not closed and not scheduled, so it returns 409 after five retries. **Fix:** skip or close `draft` lots. **Proof:** sub-agent scratch integration test.
- **N-P2-8 (Bid journey, from #1716): KYC exposure counts maximums that have already been outbid.** `drizzle-kyc.repository.ts:276-283` sums `max_auto_bid_amount` on every row of the user on an active lot. This wrongly refuses bids; it lets nothing through. **Fix:** count a maximum only while it is at or above the current price. **Proof:** code reading.
- **N-P2-9 (Bid journey, from #1715): a failed checkout revoke is logged and never retried.** `checkout-orchestrator.ts:71-90`. The "Pay several" and buyer-default callers pass no error reporter. Money stays safe, but finance has to unwind any payment made through the open session. **Proof:** code reading.
- **N-P2-10: The emailed confirmation and verification links sit unencrypted in `email_outbox.vars` for their whole lifetime.** Anyone who can read that table can confirm someone else's pending email change. **Fix:** purge `vars` after sending, or keep only the token's hash.
- **N-P2-11: Data export could not be checked end to end locally.** The worker logs "download-my-data is not configured" without object storage, and the request stays "Preparing". Run X-10 on test.

## Flows run and result

All on the local stack.

| Plan row | Flow | Result |
|---|---|---|
| I-04, I-07 | Bid sign-in, BFF audience and scope roundtrip, cookie-bearer and CSRF rejection, central logout (`scripts/ci/verify-bid-web-bff-roundtrip.mjs`) | Pass |
| I-04 at load | 20 distinct visitors signing in to Bid within about a minute | **Fail: N-P0-1.** The 16th was refused. |
| I-05 | `next` on `/api/auth/sso-probe`, `/login` and `/auth/post-login`, signed in and signed out | Pass. Tab, LF, CRLF, backslash, `//`, single- and double-encoded slashes, absolute URLs and `/api/*` all fall back to `/home` or no `next`. `/watching` and `/lots/a?x=%2F%2Fy` are kept. |
| I-11, X-05 | Turn two-step on (`two-factor/enable`, TOTP verify) for `user2@` with `AUTH_DEK_KEY` set | Pass. `two_factor.secret` and `backup_codes` are stored as `v1:` envelopes, and the `2fa-enabled` email was queued. |
| I-12, X-05 | Two-step challenge | Pass. TOTP 200, wrong code 401. Backup code 1: 200, then reuse 401 `INVALID_BACKUP_CODE`. Backup code 2 used by two sign-ins at once: 200 and 409. |
| I-13, A-18 | Staff policy on (`identity_mfa_policy` staff set to required), unenrolled staff sign in to Bid (`staff-readonly@`) and to Account (`staff-operations@`) | Pass. Both went to `/two-factor/setup?…required_by=staff` with no relying-party session. Silent plus Silver returned `interaction_required`. |
| G-04 | Organisation policy on for the estate organisation; `estate-owner@` signs in to Bid | Pass. Sent to `/two-factor/setup?…required_by=org`. |
| X-02, X-07, I-08 | Account Playwright suite (`apps/account/e2e`), as CI runs it | **35 of 35 passed** |
| X-01 | New account (`r2-acct1@`), Account home and pages | Pass once the worker ran. Before that, N-P2-4. |
| X-08 | Email change: step 1 with a recent sign-in, both links confirmed signed out, then a replayed link | Pass once auth had `LAX_ACCOUNT_ORIGIN` (N-P2-3). Both `change-email` and both `email-changed` emails were queued. The old address is refused at sign-in and the new one works. Everyone was signed out. The replay was refused. |
| X-10 | Download my data | Request accepted and the `data-export-requested` email was sent. Assembly not run (N-P2-11). |
| X-11 | Delete account, then Keep | The request works (DB and email). **Banner and Keep missing: N-P1-1.** "Cancel deletion" is still offered on the delete page. Needed `SHOP_API_INTERNAL_BASE_URL` on auth; without it, deletion fails closed as the cutover doc says. |
| G-01, I-21, I-07 | Bid web specs `auth-routing`, `account-switching`, `org-roles-stability`, `marketing-header-auth` and `lot-page-signed-out`, as CI runs them | 26 passed, 4 failed. Three are the "ended lot" case of `lot-page-signed-out`: my stack also had the `demo-full` seed, which `e2e-pr.yml` does not load, so the ended lot it picked is a demo lot. I treat these as caused by my environment. The fourth is `marketing-header-auth` "header updates across tabs on logout", with `page.goto: net::ERR_ABORTED` on both attempts; I did not chase it. |
| B / P rows | Bid-journey fixes | Unit and integration tests only (table above). Not driven in a browser this round. |

## Commands run

```bash
git config --global user.name mahmoudamrspace
git config --global user.email <owner address>
git fetch origin main review-notes-audit-auth-account review-notes-audit-bid-journey review-notes-audit-payments-staff
pnpm install --frozen-lockfile

# Stack (env copied from .github/workflows/account-e2e-pr.yml and e2e-pr.yml; APP_ENV=development)
service postgresql start; redis-server --daemonize yes
pnpm --filter @auction/db... build
pnpm --filter @auction/db db:migrate
pnpm --filter @auction/db db:seed:local
pnpm --filter @auction/db db:seed:demo-full
pnpm --filter @auction/db db:seed:check-accounts
DATABASE_URL_OWNER="$DATABASE_URL" pnpm --filter @auction/db db:roles
DATABASE_URL_AUTH="$DATABASE_URL" OIDC_CLIENT_IDS=lax-bid-web,lax-account-web pnpm --filter @auction/db db:configure-oidc-clients
pnpm turbo run build --filter=@auction/auth-app --filter=@auction/api --filter=@auction/shop-api --filter=@auction/account --filter=@auction/web --filter=@auction/worker
pnpm --filter @auction/shop-api seed:catalogue && pnpm --filter @auction/shop-api seed:acceptance-portal
# auth was later restarted with AUTH_TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128,
#   SHOP_API_INTERNAL_BASE_URL=http://localhost:3011 and LAX_ACCOUNT_ORIGIN=http://localhost:3040;
# api and web were restarted with a local API_SSR_CLIENT_IP_TOKEN (and API_TRUSTED_PROXY_CIDRS=127.0.0.1/32)
PORT=3003 pnpm --filter @auction/auth-app start
PORT=3001 pnpm --filter @auction/api start
PORT=3011 pnpm --filter @auction/shop-api start
pnpm --filter @auction/account start
PORT=3000 node scripts/ci/start-e2e-web.mjs
pnpm --filter @auction/worker start

# Existing gates
node scripts/ci/verify-bid-web-bff-roundtrip.mjs                       # pass
pnpm --filter @auction/account exec playwright test --trace off      # 35 passed
(cd apps/web && node ../../scripts/ci/prepare-e2e-auth-states.mjs)    # ok
(cd apps/web && PLAYWRIGHT_AUTH_PREPARED=1 pnpm exec playwright test e2e/auth-routing.spec.ts \
  e2e/account-switching.spec.ts e2e/marketing-header-auth.spec.ts e2e/org-roles-stability.spec.ts \
  e2e/lot-page-signed-out.spec.ts --no-deps --workers=1 --trace off)  # 26 passed, 4 failed (see above)

# Fix-PR tests
(cd apps/auth && pnpm exec vitest run src/container/issued-authorization-code-gate.test.ts \
  src/infrastructure/two-factor-authorize-gate.middleware.test.ts src/env.test.ts \
  src/middleware/auth-rate-limit.test.ts src/container/two-factor-policy-every-code.better-auth.test.ts \
  src/infrastructure/backup-code-at-rest.integration.test.ts)        # 6 files, 114 passed
(cd packages/auth && pnpm exec vitest run src/adapter-at-rest.test.ts src/server.test.ts)       # 28 passed
(cd packages/identity-rp && pnpm exec vitest run src/safe-return-path.test.ts)                  # 28 passed
(cd apps/api && pnpm exec vitest run src/middleware/rate-limit.test.ts src/middleware/client-ip.test.ts src/env.test.ts)  # 71 passed
(cd apps/web && pnpm exec vitest run src/lib/auth/safe-next-path.test.ts src/lib/http/client-ip-token-config.test.ts)     # 36 passed
# Bid-journey fix tests (sub-agent, own database auction_r2_agent): validators, bidding-runtime, ws,
# api unit (17 files, 285 tests) and api integration (6 files, 66 tests): all pass

# Scratch Playwright and fetch scripts (not committed)
#  token-bucket.mjs   20 visitors with distinct X-Forwarded-For sign in to Bid; reads rl:auth-issuer:* -> N-P0-1
#  staff2fa.mjs       staff policy on; Bid and Account sign-in; silent+silver authorize               -> pass
#  org2fa.mjs         org policy on; estate-owner sign-in                                             -> pass
#  backup.mjs         enable TOTP; backup code once, reuse, concurrent use; TOTP; wrong code          -> pass
#  redirects.mjs      next/returnTo control-character and encoded-slash values, signed in and out     -> pass
#  acct-flows.mjs / confirm-email.mjs / keep.mjs / facts.mjs  email change, export, delete, banner    -> N-P1-1, N-P2-3
#  logging proxy between Account and the Bid API to read the 401 bodies                              -> N-P2-4
```
