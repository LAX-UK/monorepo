# Review: PR #1716 (bidder eligibility: suspended bidders refused on every bid path, KYC threshold weighs the amount bid; audit bid P1-4 / P1-5)

Reviewed head: `171c3d1e` (on top of `9cd61ee3`). I then pushed `61b08526` to the PR branch; it changes one test (see Nits).
Audit inputs: `review-notes-audit-bid-journey:audit.md` (P1-4, P1-5). `review-notes-audit-auth-account` and `review-notes-audit-payments-staff` have no finding on bid eligibility. The only suspension item in payments-staff is about invitation grants, which is out of scope.

## Summary

The rule-pipeline part is done in the right layer.
- A `not_suspended` rule runs first in `createBidEligibilityRules`, backed by a new `BidderSuspensionGate` over the existing `DrizzleUserSuspensionChecker`. That checker reads the DB directly, with no cache.
- It is wired into both the api and worker `BidEligibilityService`s. Every path that executes a bid goes through `assertCanPlaceBid`:
  - web and operator bids, through the pre-placement validator
  - set and raise auto-bid (`auto-bid.service.ts:102`)
  - absentee replay in the worker (`placeBid` with `placedVia: "absentee"`)
  - standing-maximum re-validation in `ProxyAutoBidResolver.filterIneligibleStates`
- A suspended account's maximum is cancelled the next time it would compete, with a `bid.proxy_cancelled` event whose reason is `account_suspended`.
- The KYC threshold now weighs `max(amount, maxAutoBidAmount)` on top of existing exposure, without counting the bidder's own winning bid on the same lot twice.

Two parts of the audit's fix are missing, and both leave the P1 outcomes reachable:
- A suspension cancels nothing, so a suspended account that already leads still wins at close.
- KYC exposure still ignores open maximums and scheduled absentee maximums, so the threshold can be stepped around one lot at a time.

No migration. tsc, biome and every static guard pass. The new tests fail when the fix is reverted. The full worker suite showed that the PR had broken one existing worker unit test; I fixed that mechanically on the branch (see Nits). The other full-suite failures are environmental, a missing `api_app` DB role locally.

## Findings

1. **A suspension cancels nothing, and a suspended account that is already leading still wins.**
   - **Where.**
     - `apps/api/src/container/adapters/drizzle-admin-user-suspender.ts:25-61` (unchanged) writes `suspendedAt` and an event, and nothing else.
     - `packages/lot-lifecycle-app/src/clerk-lot-outcome.service.ts:142` / `findEligibleBidsForLotClose` has no suspension filter.
   - **Scenario.**
     1. An account leads a lot, with or without a proxy maximum, and is then suspended.
     2. If nobody else bids before the end, no re-validation ever runs, and close makes the suspended account the winner. An invoice and notices follow.
     3. If someone does bid, the maximum is cancelled lazily (correctly, with an audit event). But the suspended account's scheduled absentee bids stay `scheduled` until replay, and its proxies stay live in the data (and in the bidder UI), until something triggers a resolve.
   - The audit's fix said: "On suspension, clear the account's proxy maximums and void its scheduled absentee bids."
   - **Fix.**
     - In `suspendMany`'s transaction, for each user:
       - clear the user's proxy maximums on active lots, emitting `bid.proxy_cancelled` with `reason: "account_suspended"` for each lot;
       - mark scheduled absentee bids `voided` with `cancellationReason: "account_suspended"`.
     - Decide the close-time policy, and test it against real Postgres:
       - either exclude suspended bidders in `findEligibleBidsForLotClose`, so the next eligible bid wins or the lot is voided under the existing `no_valid_winner` path;
       - or flag the lot to staff before settling it.

2. **KYC exposure still leaves out open maximums and scheduled absentee maximums.** `packages/persistence/src/repositories/drizzle-kyc.repository.ts:259-280`
   - **Cause.** Exposure is still the sum of the user's *winning bid amounts*, which are current prices. The audit's second fix bullet ("count open ceilings and scheduled absentee maximums as exposure") is not implemented.
   - **Scenario.** An unverified account; the default threshold is £1,000.
     - It schedules absentee bids with a £900 maximum on ten lots. Each scheduling check (`absentee-bid.service.ts:93`) sees exposure 0 + 900 and passes.
     - At replay, each lot sees exposure equal to the few opening-price winning bids elsewhere, plus 900, and passes.
     - The same works with £800 proxy maximums set lot by lot: about £10 of exposure per earlier lot, plus 800.
     - Result: about £9,000 of standing commitments, all accepted without KYC.
   - **Fix.**
     - Define exposure as the sum over lots (excluding `excludeLotId`) of `max(own winning amount, own active proxy ceiling)`, plus the maximums of the user's `scheduled` absentee bids.
     - Keep the single query in `getPendingExposure`.
     - Extend `bid.eligibility.integration.test.ts` with a two-lot case and an absentee case.

## Nits

- **Fixed on the branch (`61b08526`).** `apps/worker/src/bidding/create-worker-bid-eligibility.test.ts` ("applies strict email eligibility before absentee replay proceeds") failed on this PR. The new `not_suspended` rule runs first and queried the test's stub `db: {}` (`TypeError: this.db.select is not a function`). The test also still expected `assertSelfServiceEligible("user-1")` without the new `bid` argument. I gave the stub a `select` chain that returns no profile, and asserted the `{ amount, lotId }` argument. Test only, no production change. The worker test passes, and biome and the worker typecheck are clean.
- **Refused absentee bids are marked `lost`.** An absentee bid refused because the account is suspended is recorded as `lost` with `cancellationReason: "account_suspended"` (`packages/bidding-runtime/src/absentee-bid.service.ts:245/248`). That tells staff and reports the bid was outbid. `voided` would describe it better. This disappears once finding 1 voids them at suspension.
- **No suspension check when an absentee bid is scheduled.** `AbsenteeBidService.schedule` (`:93`) calls the identity gate directly, not the rule pipeline, so suspension is only caught by the HTTP `requireAuth` guard. An operator or staff-entered absentee bid for a suspended client is accepted and only fails at replay. Call the suspension gate there too.
- **Test-name overclaim.** `bid.eligibility.integration.test.ts` is titled "across every bid path", but it only covers direct bids and proxy re-validation. Add absentee replay, and the worker wiring, against real Postgres.
- **Interface drift.** `IKycGateService.getStatus(userId)` (`apps/api/src/services/kyc/ports.ts:32`) does not declare the optional `bid` that the implementation now takes.
- **Behaviour changes worth a release note.**
  - Standing-maximum re-validation now weighs the full ceiling plus exposure elsewhere, so a maximum accepted earlier can be cancelled with `kyc_required` once the user wins other lots.
  - Telephone and saleroom bids for unverified clients above the threshold are now refused on the operator path too.
  - Both are consistent with the audit, but staff and support should know.

## Checked and correct

- **Suspension rule.**
  - It runs first, so it is cheap and its refusal is not masked by other errors.
  - It uses `placedByUserId`, which is always the bidder, operator channels included.
  - It returns 403 `account_suspended`.
  - The worker and api factories both pass the gate, and `createBidEligibilityForTest` matches. There are no other `new BidEligibilityService(` sites.
- **Proxy cancellation.** A suspended account's proxy is cancelled through the existing `cancelProxy`, which clears it, notifies the user and publishes `bid.proxy_cancelled` in the bid transaction. An unsuspended account's proxy keeps competing (tested).
- **KYC amount.**
  - `effectiveAmount = max(amount, maxAutoBidAmount)` is passed through `KycBidGate` → `IKycThresholdGate.enforceThreshold`, in both the api `KycGateService` (via `VeriffKycService`'s spread delegation) and the worker `WorkerKycThresholdGate`.
  - `excludeLotId` stops the bidder's own winning bid on the lot being counted twice; a test fails without it.
  - `require-kyc` middleware and checkout still check without an amount, as before.
- **Tests fail without the fix.**
  - Reverting all non-test source changes fails the unit tests (suspension, identity gate, threshold evaluation, eligibility service).
  - Reverting only the rule and the threshold sum fails 4 of 7 integration tests.
  - Removing only `excludeLotId` fails the "own leading bid counted twice" integration test.
- **Migrations.** None.

## Commands run

```
git fetch origin pull/1716/head:pr1716; git worktree add ../wt1716 pr1716; pnpm install --frozen-lockfile
pnpm turbo run build --filter="@auction/api^..." --filter="@auction/worker^..."
pnpm exec biome check .                      # 0 errors (3 existing warnings in packages/staff-ui, unrelated)
pnpm turbo run typecheck --filter=@auction/api --filter=@auction/worker --filter=@auction/bidding-runtime --filter=@auction/persistence   # pass
every ci:verify guard: lint:ui-guardrails lint:client-boundary lint:admin-capability-drift lint:deps lint:layers
  lint:web-guardrails lint:web-hop-links lint:lib-admin-boundaries lint:staff-legacy-shell lint:bid-public-kit
  lint:web-barrel-imports lint:datetime lint:staff-route-composition lint:z-schema-transform lint:e2e-portfolio
  lint:e2e-tags lint:test-mocks lint:client-copy lint:brand-name lint:seller-commission lint:compositor
  lint:route-js-budget ci:shop-architecture ci:seo-migration ci:docker-patches ci:identity-boundary
  ci:identity-extractability ci:identity-exit-criteria scripts/lint-queue-registry.mjs   # all pass
(packages/bidding-runtime) vitest run        # 19 files, 124 tests pass
DATABASE_URL=... (apps/api) vitest run --maxWorkers=2 bid.eligibility.integration bid-eligibility.service kyc absentee-bid   # 12 files, 152 pass
DATABASE_URL=... (apps/api) vitest run --maxWorkers=2          # 790 files: 789 pass, 1 fail (record-signed-agreement: `set local role api_app`, local DB has no app role; fails identically on base 9cd61ee3)
DATABASE_URL=... (apps/worker) vitest run --maxWorkers=2       # 333 files: 3 fail. create-worker-bid-eligibility.test.ts was a PR regression, fixed in 61b08526 (4/4 pass after).
                                                               #   bid-refunds-books / payout-bills-books integration: role "api_app" does not exist (environmental)
DATABASE_URL=... (packages/persistence) vitest run --maxWorkers=2   # 190 files: 2 fail (agreement versions, seller proceeds reader: same api_app role error; fail on base too)
revert-to-prove (local only, restored afterwards): full source revert; rule + threshold-sum only; excludeLotId only -> failures listed above
```

Verdict: FIX FIRST

## Fixes after review

Merged `origin/main` into the PR branch (no rebase), then fixed on top. Fix commit: `4e6050e8` (pushed to `fix/bid-eligibility`). The PR body is updated.

| # | Item | Fix | Evidence |
|---|------|-----|----------|
| 1 | Suspension cancels nothing; suspended leader still wins | `DrizzleAdminUserSuspender.suspendMany` now, in the same transaction, clears the account's proxy maximums on active lots (one `bid.proxy_cancelled` per lot, reason `account_suspended`) and voids its scheduled absentee bids. Close policy: `findEligibleBidsForLotClose` excludes suspended bidders, so the next eligible bid wins, or the lot is voided under `no_valid_winner`. I chose exclusion over flagging because the existing void path already handles it and a lifted suspension restores the bidder. Not done: the in-app proxy-cancelled notification to the user (the resolver's notifier is not available inside the suspension transaction); the audit event is recorded. | `drizzle-admin-user-suspender.integration.test.ts` (2) and `drizzle-bid.close-suspension.integration.test.ts` (3) on real Postgres; all fail with the source reverted |
| 2 | KYC exposure ignored open and scheduled maximums | `getPendingExposure` is one query: per lot (excluding `excludeLotId`) the larger of own winning amount, own open proxy maximum and own scheduled absentee maximum, then summed. | `bid.eligibility.integration.test.ts`: two-lot proxy case and absentee case fail without the fix; a same-lot absentee maximum is not double counted |
| N1 | Worker test regression | Already fixed in `61b08526`. | worker `create-worker-bid-eligibility.test.ts` passes |
| N2 | Refused absentee bids marked `lost` | Replay refusal with `account_suspended` now calls `markVoided`; other refusals stay `lost`. `markVoided` also clears `executingAt`. | `absentee-bid.suspension.test.ts` (unit); integration replay test |
| N3 | No suspension check at absentee schedule | `AbsenteeBidService` takes an optional suspension gate, checked before the identity gate; wired in the API container through the API wrapper (`apps/api/src/services/absentee-bid.service.ts` is a separate class that also needed the pass-through; a missed wiring was caught by tsc). | `absentee-bid.suspension.test.ts`, API wrapper test |
| N4 | Test-name overclaim | Renamed; added absentee replay against real Postgres. The worker wiring is covered by the shared service, not a separate worker integration test. | `bid.eligibility.integration.test.ts` |
| N5 | `getStatus` interface drift | `IKycGateService.getStatus(userId, bid?)`. | tsc |
| N6 | Release notes | Listed in the PR body, plus: suspending now ends proxies and absentee bids immediately, and unsuspending does not restore them. | PR body |

### Verification

```
pnpm exec biome check .                       # 0 errors (3 existing warnings)
pnpm turbo run typecheck --filter=@auction/api --filter=@auction/worker --filter=@auction/bidding-runtime --filter=@auction/persistence   # 33/33
every ci:verify guard incl. lint:e2e-tags, ci:identity-boundary, lint-queue-registry   # all pass
DATABASE_URL=... vitest run --maxWorkers=2:
  bidding-runtime  21 files, 130 tests pass
  persistence      190 files: 2 fail (agreement versions, seller proceeds reader: missing api_app role; fail on base too)
  worker           333 files: 5 tests fail in bid-refunds-books.integration (same missing api_app role)
  api              793 files: 1 fail, record-signed-agreement (same missing api_app role)
revert-to-prove: reverting the five source files fails all 7 new integration tests and 2 new unit tests.
```

## Final recheck (head 629235c4)

Head checked: `4e6050e8` from the PR. It did not include the latest `origin/main`, so I merged `origin/main` into it with no rebase. The merge had no conflicts and none of the incoming files are on the bid or KYC paths. I pushed the merge as `629235c4` to `fix/bid-eligibility`; it makes no other change.

**Findings**

| # | Status | Evidence at `629235c4` |
|---|--------|------------------------|
| 1 | Fixed. Suspending an account clears its proxy maximums on active lots, with one `bid.proxy_cancelled` per lot and reason `account_suspended`, and voids its scheduled absentee bids, all in the suspension transaction. `findEligibleBidsForLotClose` skips suspended bidders. | `drizzle-admin-user-suspender.integration.test.ts` (2) and `drizzle-bid.close-suspension.integration.test.ts` (2 of 3; the third is the "restored after unsuspension" control and passes either way) fail with the source reverted. |
| 2 | Fixed. `getPendingExposure` is one query that sums, for each lot other than the one being bid on, the largest of the account's winning amount, its open proxy maximum and its scheduled absentee maximum. | The two-lot proxy case and the other-lot absentee case in `bid.eligibility.integration.test.ts` fail with the source reverted. The same-lot case is not double counted and passes. |
| N2 | Fixed. An absentee bid refused at replay for suspension is now `voided`, not `lost`. | The integration replay test and `absentee-bid.suspension.test.ts` fail with the source reverted. |
| N3 | Fixed. Absentee scheduling checks suspension, and the API wrapper passes the gate through. | `absentee-bid.suspension.test.ts`. The API wrapper test fails when only the wrapper is reverted. |
| N1, N4, N5, N6 | Fixed (worker test, test name, `getStatus` signature, release notes in the PR body). | tsc, the worker suite, the PR body |

Reviewed and correct:
- Taking the largest amount per lot matches how ceilings are already read elsewhere (`aggregateBidderCeilings`, `listBidderCeilingStates`).
- `excludeLotId` is passed by the API gate and by the worker gate.
- An unsuspended account's maximum keeps competing.

**Revert-to-prove** (local only; the revert was restored and never pushed). I reset `drizzle-admin-user-suspender.ts`, `drizzle-bid.repository.ts`, `drizzle-kyc.repository.ts` and `bidding-runtime/src/absentee-bid.service.ts` to `61b08526`, the PR state before the review fixes, and rebuilt. Results:
- 7 of the new integration tests failed.
- 2 of the 3 tests in `absentee-bid.suspension.test.ts` failed.
- Reverting only the API absentee wrapper failed its pass-through test.

After restoring the source, the same 5 test files pass: 46 tests.

**Checks at `629235c4`**

```
pnpm install --frozen-lockfile; build of api^... and worker^...      # ok
db:migrate on a fresh Postgres 16 database                           # ok
ci:verify static part (biome + every lint:/ci: guard incl. lint:e2e-tags, lint-queue-registry)   # exit 0; biome 0 errors, 3 existing warnings
turbo typecheck api, worker, bidding-runtime, persistence, lot-lifecycle-app   # 34/34
vitest run --maxWorkers=2 with DATABASE_URL:
  bidding-runtime  21 files, 130 tests pass
  api              792 pass, 1 skipped (793), 8113 tests pass. The record-signed-agreement failure noted before is gone because I created an api_app role locally.
  worker           307 pass, 26 skipped (333). The skipped files need REDIS_URL, Zoho or role-specific URLs, and none is on the bid-eligibility path.
  persistence      188 pass, 1 fail, 1 skipped. The failure is the seller proceeds reader: `set local role worker_app`, a role missing locally (environmental, unrelated).
  lot-lifecycle-app  has no test files
```

**Remaining (does not block shipping)**
- Suspension records the `bid.proxy_cancelled` event but sends the account no in-app "maximum cancelled" notice. The account already gets the suspension email, so this is follow-up polish.

Verdict: SHIP
