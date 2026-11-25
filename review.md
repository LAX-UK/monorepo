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
