# Review: PR #1730 `fix/r2-seller-notice-and-checkin`

Scope: findings **N2** (sellers never get the lot-ended notice) and **N4** (saleroom check-in re-approves a rejected registration and overwrites its bid limit, with no fresh sign-in and no audit) from `origin/review-notes-audit-r2-bid-money-staff:audit.md`.

Head reviewed: `9876032b`, against `origin/main` at `a38933a9`.

## What the PR does

**N2**
- Adds a new `LotEndedSellerNoticeStager` in `packages/bidding-runtime`, backed by `DrizzleLotSellerNoticeRecipientReader`. The reader lists the selling legal entity's accepted, non-removed owners, admins and consignors, plus its primary admin.
- The stager stages one `lot_ended_seller` outbox row per person, with key `lot_ended_seller:<lot>:<user>`.
- All three close paths now use it: the API timed close coordinator, the worker timed close, and buy-now (`BidCriticalNotificationStager`). The dead `lot.sellerId` branch is gone.

**N4**
- `checkInWithPaddle` now reads the existing registration `FOR UPDATE`.
- It refuses `rejected` and `withdrawn` registrations (`RegistrationNotCheckInEligibleError`, 409).
- It refuses a different limit on an existing registration (`CheckInBidLimitLockedError`, 409).
- It drops `bidLimit` and `rejectionReason` from the conflict `SET`, and guards the upsert with `setWhere status IN (pending, approved)`.
- The service publishes `sale_registration.decided` (`source: "saleroom_check_in"`, with the actor) when the check-in created or approved the registration. `source` is added to the PII allowlist.

## How I checked it

All runs used real Postgres 16 (fresh database, all migrations applied) and Redis, with `--maxWorkers=2`.

**With the PR**
- All 10 new and changed test files pass: persistence 10, bidding-runtime 5, api 20, worker 4.
- Wider suites also pass:
  - `apps/api` services/lot-lifecycle, saleroom, routes/admin, container and middleware: 103 files, 1,599 tests;
  - worker lifecycle and bidding: 26;
  - all of bidding-runtime: 131;
  - persistence saleroom and lot repositories: 58.
- `tsc --noEmit` for api and worker and `biome check` on the changed files are clean.

**Full revert of the modified source files to `origin/main`, tests kept**
- Persistence: **7 of 7 check-in repository integration tests fail** on real assertions. For example, "never re-approves a rejected registration" fails because the promise resolved instead of rejecting.
- Service: 3 of the 4 new check-in decision tests fail. "publishes no decision when the registration was already approved" passes both ways, which is expected.
- N2: the tests fail as well, but mostly on missing exports. So I also ran a behavioural mutation.

**Behavioural mutation for N2.** I kept the PR, but made the stager key on the old `lot.sellerId`.
- **10 tests fail across all three paths:**
  - the API coordinator unit tests and the API timed-close integration test;
  - the worker unit and integration tests, including idempotent replay;
  - the buy-now unit and integration tests.
- The tests catch the original bug on every path.

## Findings

### C1 (blocker): check-in still sets a bid limit without a recent sign-in

**Where.**
- `POST /admin/sales/:saleId/registrations/check-in` (`saleroom.routes.ts`) is not in `dangerous-staff-actions.ts`.
- `PATCH …/registrations/:registrationId/bid-limit` is listed there as `amount_change`.

**Failure.** The PR rightly locks the limit of an *existing* registration. But when check-in *creates* the registration, the staff-supplied `bidLimit` is written as-is. The repository's insert branch uses `bidLimit: input.bidLimit ?? null`. Any session of any age with saleroom-operate and sales access can therefore:
- create an approved registration with an arbitrary limit for an eligible person;
- or create one with no limit at all.

The same change on the registrations screen needs step-up. N4 asked for a "fresh sign-in", and that is still missing on this path.

**Fix.** Choose one:
- (a) Put the check-in route behind the recent-sign-in check whenever the body carries `bidLimit`. Do it with the gate's `requireRecent` in the route, or with a body-aware rule in the gate. Add a test: a check-in with a limit and a stale session gets 403 `step_up_required`, and nothing is written.
- (b) Stop accepting `bidLimit` on check-in. Create the registration without a staff-set limit, and send desk staff to the bid-limit route, which already needs step-up and publishes `sale_registration.bid_limit_changed`.

Either way, also publish `sale_registration.bid_limit_changed` (`previousLimit: null`) when a check-in creates a registration with a staff-set limit. Then limit audits read from one event type.

### C2 (blocker for the audit requirement): the decision event is written outside the check-in transaction, and a retry loses it for good

**Where.** `saleroom-check-in.service.ts`. `this.events.publish(...)` runs after `repo.checkInWithPaddle` has committed its own transaction.

**Failure.**
- If the outbox write fails (a DB blip, or a schema or PII-allowlist rejection), the registration is already approved and checked in. The desk sees a 500.
- When staff retry, the repository reports `previousStatus: "approved"`, so the service publishes nothing. The approval then has no `sale_registration.decided` record and the person gets no notice.
- `IDomainEventSink.withTx` exists to avoid exactly this.

**Fix.**
- Run the write and the event in one transaction. Let `checkInWithPaddle` accept an `onWritten(tx, result)` callback, or a `DomainEventConnection`-bound sink, and call `events.withTx(tx).publish(...)` inside the repository transaction.
- Or move the transaction into the service, as a unit of work.
- Add an integration test: with a sink that throws, the registration is still pending (or absent) afterwards and no paddle is assigned.

### C3 (should fix): re-checking-in an approved registration overwrites who approved it

**Where.** The conflict `SET` in `drizzle-saleroom-check-in.repository.ts` always writes `decidedAt: now` and `decidedByUserId: input.decidedByUserId`.

**Failure.** A registration that a sales manager approved last week now shows the desk clerk as the decider, at check-in time. No event is published, because `previousStatus` is `approved`. So the original decision is lost from the row and nothing records the change.

**Fix.**
- Set `decided_at` and `decided_by_user_id` only when the row was `pending`, for example `CASE WHEN status = 'pending' THEN excluded.decided_at ELSE sale_registration.decided_at END`.
- Since the row is already locked `FOR UPDATE`, you can also branch in TypeScript: use an `UPDATE` for an existing row and an `INSERT … ON CONFLICT` only when none existed.
- Extend "checks an approved registration in again" to assert that `decidedByUserId` and `decidedAt` are unchanged.

### C4 (should fix, SOLID): the seller notice dependency is optional, so a missed wiring silently brings N2 back

**Where.**
- `LotLifecycleNotificationCoordinator(…, sellerNotice: … | null = null)`;
- `BidCriticalNotificationStager(…, sellerNotice: … | null)`;
- `BidServiceOptions.lotEndedSellerNotice?`.

All three call it as `this.sellerNotice?.stage(...)`.

**Failure.** The wiring is correct today: `create-lot-lifecycle.ts`, `create-bidding-saleroom.ts`, `create-worker-bidding.ts` and `create-worker-lifecycle-executor.ts` all construct it. But no test goes through those composition roots. Any future close path or container that forgets the argument compiles and ships without seller notices, which is the same silent failure N2 was. The worker already makes it required, so the two apps differ.

**Fix.**
- Make the dependency required in all three. Pass a no-op stager explicitly where a test needs none.
- Add a container-level test that builds the API container and the worker executor and checks that a close stages a `lot_ended_seller` row.

### C5 (nits)

- The recipient rule (owner, admin, consignor, primary admin) is a second, slightly different copy of `DrizzleNotificationFanoutReader.listEntityRecipients` (owner, admin, finance). The difference is reasonable. Name the rule once in the domain, as "who acts for an entity as seller" or "as payee", so the two do not drift.
- `RegistrationNotCheckInEligibleError("declined")` is thrown when the upsert's `setWhere` filters the row out. The status there is really "decided concurrently". The message is fine, but logging the real status would help support.
- `sameBidLimit` compares with `Number(...)`. That is fine for the validated `numeric(…, 2)` strings here, but prefer the shared money helper, so one comparison rule applies everywhere.

## What is correct

**N2**
- All three close paths are covered and share one implementation.
- Recipients come from `sellerLegalEntityId` and exclude removed and unaccepted members.
- The notice is staged in the close transaction and is idempotent per lot and person, as the replay test shows.

**N4, capability.** The route requires saleroom-operate *and* sales access. That is at least as strict as approve or reject on the registrations screen (sales access only).

**N4, decisions are kept**
- Rejected and withdrawn registrations are refused, including when a decision lands concurrently.
- The existing limit is never overwritten.
- The approval of a pending registration now publishes `sale_registration.decided` with the actor.

## Verdict

Verdict: FIX FIRST

Exact fixes required before merge:
1. C1: require a recent sign-in for any check-in that sets a bid limit, or remove `bidLimit` from check-in and use the bid-limit route. Publish `sale_registration.bid_limit_changed` when a check-in creates a registration with a staff-set limit. Add the stale-session 403 test.
2. C2: publish `sale_registration.decided` inside the check-in transaction, using `events.withTx(tx)`. Add the "sink throws, nothing committed" integration test.
3. C3: keep `decidedAt` and `decidedByUserId` on re-check-in of an approved registration, with the test assertion.
4. C4: make the seller-notice stager a required dependency on every close path, and add a composition-root test.

## Fixes after review

Fixed on `fix/r2-seller-notice-and-checkin` (commit `e77e6eb6`). Real Postgres 16 (all migrations and role grants applied) and Redis, `--maxWorkers=2`.

- **C1 (blocker): option (a).**
  - `POST /admin/sales/:saleId/registrations/check-in` now needs a recent sign-in whenever the body carries a `bidLimit`. The guard (`stepUpWhenSettingBidLimit`) sits after the capability checks and before validation, so nothing is written on a stale session. A check-in with no limit still works on any session, so the desk is not asked to sign in again for ordinary check-ins.
  - The route is in the dangerous-action registry as `registration.check-in-bid-limit` (`amount_change`, enforced by the route), so the drift test proves the guard is mounted.
  - When a check-in creates a registration with a staff-set limit it also publishes `sale_registration.bid_limit_changed` (`previousLimit: null`, `source: "saleroom_check_in"`). `source` is added to that event's PII allowlist. Limit audits now read from one event type.
  - Tests: a stale session with a limit gets 403 `step_up_required` and the service is never called; a recent session is accepted; no limit on a stale session still works. Service tests cover the new limit event and show it is not published when the limit was not set by the check-in.
- **C2 (blocker).**
  - `checkInWithPaddle(input, onWritten?)` now runs `onWritten(tx, result)` inside the repository transaction. The service publishes `sale_registration.decided` (and the limit event) through `events.withTx(tx)`, so the event commits or rolls back with the check-in. A failed write leaves the registration as it was, and a retry records the decision.
  - Tests (real Postgres): an event written in the hook commits with the check-in; a hook that throws leaves a new registration absent, with no paddle and no profile paddle written, and the event not stored; a hook that throws leaves a pending registration pending, unpaddled and undecided, and the retry then succeeds as a pending-to-approved check-in. A service test shows the sink is bound to the transaction and that a failing write fails the check-in.
- **C3.** On conflict, `decided_at` and `decided_by_user_id` are set only when the row was `pending` (a `CASE` on the existing status), so a re-check-in of an approved registration keeps who approved it and when. Test: the existing "checks an approved registration in again" scenario now asserts both are unchanged and that `checked_in_at` is still set.
- **C4.**
  - The seller notice is required on every close path: `LotLifecycleNotificationCoordinator`, `BidCriticalNotificationStager` and `BidServiceOptions.lotEndedSellerNotice` no longer accept `null` or an omitted value, and the `?.` calls are gone. They depend on the new `ILotEndedSellerNotice` port. Tests that do not exercise the notice pass the explicit `NO_LOT_ENDED_SELLER_NOTICE` no-op, which a source scan test (`lot-ended-seller-notice.wiring.test.ts`) proves is never used outside tests.
  - Composition-root tests: the API's `createLotLifecycle` (`create-lot-lifecycle.seller-notice.integration.test.ts`) and the worker's `createWorkerLifecycleExecutor` (`create-worker-lifecycle-executor.integration.test.ts`, run as the `worker_app` role) each close a real lot through `processEndJob` and assert that `lot_ended_seller` rows exist for the owner and admin. Swapping the real stager for a no-op in either root made its test fail. The compile-time requirement is what stops a forgotten argument; these tests stop a root from wiring a no-op.
- **C5 (nits).** `sameBidLimit` now uses the shared `moneyEq` helper. The recipient-rule naming and the "declined" status text are left as they were; they are not blockers.

### Checks run

- Failing without the fixes: with the check-in repository, service, route and registry put back to the PR's versions and the new tests kept, 4 of 11 repository integration tests and 6 of 31 service and route tests failed (C1 stale-session 403, C2 hook and transaction behaviour, C3 decider kept).
- `tsc --noEmit` clean for `packages/persistence`, `packages/bidding-runtime`, `packages/types`, `apps/api` and `apps/worker`; `biome check .` clean.
- Every static-checks guard from `.github/workflows/ci.yml` passes (`ci:auth-terraform-env` cannot run here: no Terraform directory, and it is not in that job).
- Suites: `apps/api` 799 files and 8,186 tests; `apps/worker` 337 files and 3,353 tests, including the worker role-contract suites run as `worker_app` with `WORKER_ROLE_CONTRACT_REQUIRED=true`; `packages/persistence` 192 files and 1,209 tests; `packages/bidding-runtime` 132; `packages/types` 341. All passed.

## Final recheck

I checked only C1 to C5, "Fixes after review" and the CI fix (in `docs/pr-notes/pr-1730-notes.md`) at head `4b0db6f8`. That head includes the merge of `origin/main` at `94e175c1`, and the branch is not behind main. Everything ran against real Postgres 16 (a fresh database with all migrations and role grants) and Redis, with `--maxWorkers=2`.

**On the head**
- These all pass:
  - check-in repository integration: 11;
  - seller-notice wiring scan: 1;
  - the API container seller-notice test, check-in route and service tests, the bid proxy-rules, concurrency, eligibility and organisation-limit integration suites, `bid.service.test.ts` and `src/middleware`: 34 files, 295 tests;
  - the worker composition-root test, run as `worker_app` with `WORKER_ROLE_CONTRACT_REQUIRED=true`: 1.
- `tsc --noEmit` is clean for api, worker, bidding-runtime, persistence and types. `biome check` is clean on the 43 changed files.

**Each fix, reverted with its tests kept**
- **C1 (fixed).**
  - With the `stepUpWhenSettingBidLimit` guard taken off the route, 2 tests fail: "refuses a limit from a stale sign-in with step_up_required, and writes nothing" and the registry drift test.
  - The guard reads a cloned body and asks for step-up only when `bidLimit` is set. A body that is not JSON falls through to validation, which refuses it, so nothing is written.
  - The service publishes `sale_registration.bid_limit_changed` with `previousLimit: null` only when the check-in created the registration with a limit.
  - Limitation: removing only the registry entry leaves every test green. The drift test checks one direction only: each entry needs a guard, but a guard does not need an entry. The route is still protected, because the guard is what enforces it. This is a nit, not a blocker.
- **C2 (fixed).**
  - With the repository put back to its pre-fix version, 4 of 11 integration tests fail: the event commits with the check-in; a hook that throws leaves a new registration absent; a hook that throws leaves a pending registration pending; and the C3 test.
  - With the service put back to its pre-fix version, 5 of 23 service and route tests fail, including "publishes through the sink bound to the check-in transaction" and the limit-event test.
  - The hook runs inside `db.transaction`, before the result is returned.
- **C3 (fixed).** I changed only the two `CASE` expressions back to `now` and `input.decidedByUserId`. One test then fails: "keeps who approved a registration, and when, when it is checked in again". Postgres evaluates the conflict `SET` against the existing row, so `status = 'pending'` there is the status before the update, which is correct.
- **C4 (fixed).** I swapped the real stager for a no-op in `createLotLifecycle` (API) and in `createWorkerLifecycleExecutor` (worker). Each composition-root test then fails. `sellerNotice` and `lotEndedSellerNotice` are required types; the `?.` calls are gone.
- **C5.** `sameBidLimit` uses `moneyEq`. The other two nits are left as recorded, which is acceptable.
- **CI fix (correct).** With `bid.proxy-rules.integration.test.ts` as it was after the merge, `tsc` for `apps/api` fails with TS2345: `BidServiceOptions` is missing `lotEndedSellerNotice`. With the fix it is clean. The fix is test-only and passes the explicit `NO_LOT_ENDED_SELLER_NOTICE`, like the other bid integration tests.
- **Merge with main.** The merge `b953e142` has no conflict resolution: the combined diff is empty.

**CI on `4b0db6f8`.** All checks are green: `static-checks`, `test`, both `api vitest` shards, all 8 `web vitest` shards, `worker-role-contract`, `auth-role-contract`, `build`, `browser-gates`, `account-browser-gates` and `ci-result`. `art-browser-gates` was skipped by path filter.

**Not blocking**
- The PR adds `docs/pr-notes/pr-1730-notes.md`, and this directory does not exist on `main`. Drop the file before merging, or the squash will add it to `main`.
- The registry drift test checks only one direction (see C1).

Verdict: SHIP
