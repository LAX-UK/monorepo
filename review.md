Verdict: FIX FIRST

# Review of #1739 (cross-product sign-out after two-step change, #1735)

Reviewed at 43463db95e2d0737cb957c2969931f0708ba62c0.

## Root cause: confirmed

- better-auth 1.6.22 `two-factor/index.mjs` (disable) and `totp/index.mjs` (first verify-totp) call
  `createSession(..., activeSession)` then `deleteSession(activeSession.token)` in the same request.
  `createSession` drops `id` from the override, so the new record gets a new id.
- `session_lineage.session_id` is `on delete cascade`; `oidc_rp_session.identity_session_id` is
  `on delete set null` (sid kept). The take-over ran afterwards and could no longer find the old record.
- The old same-request revocation kept the deleted id, so it also revoked this browser's products.

## Security review

- `rotatedFrom` cannot be supplied by the client: it is read server side from the id of the session
  that `getSession` authenticated from the request cookie (`create-auth-request-handler.ts:127-136`).
  It is only read for `/two-factor/disable` and the first `/two-factor/verify-totp`.
- The product re-bind by sid is limited to `subject_id = userId` and to ids from that person's own
  record, so it cannot bind another person's product sessions.
- The 503 when the snapshot read fails happens before Better Auth changes anything. That is sound.
- Replaying the take-over is idempotent (upserted lineage, re-bind, delete of a row already gone).

## Findings

1. P1 `apps/auth/src/container/create-auth-request-handler.ts:329-337`: fails open, and silently.
   If the read of the new record throws (`.catch(() => null)`) or returns null, `endOtherBrowsers`
   returns without doing anything. Nothing is written to the outbox and nothing is logged. As a
   result, `end_other_identity_sessions`, `revoke_tokens_except_session` and
   `publish_credential_changed` are all skipped.
   Scenario: a person turns two-step on because of a suspicious sign-in. A brief database error hits
   this one read. The attacker's browser and its Bid/Account sessions stay signed in, and no alert
   or retry follows. Before this PR the jobs were always made durable.
   Fix: never skip. Take the keep id from the take-over, which has already read `current.id` (return
   it from the device-session hook), or retry the read. If it still cannot be resolved, fail closed:
   enqueue the jobs keeping `rotatedFrom.id` (that ends this browser too, which is safe) and log at
   error level. The unit test "ends nobody when the new record cannot be found" pins the unsafe
   behaviour and should change with the fix.
2. P2 Test gap: the integration case (`session-takeover.integration.test.ts`, new case after
   line 403) has only one browser. Nothing proves that a second browser and its products are ended
   after the change while this browser's are kept. That is the security half of the change. Add a
   second `Browser` with its own Bid session, then assert it is revoked and a delivery is queued.
   The new case does fail without the fix (old record deleted, no device-hash match), so that
   half is proven.
3. P2 `apps/account/e2e/account-two-step.spec.ts:170-179` (X-05, now active): `signOut` only waits
   for any `/oauth2/authorize` request. It does not assert that the sign-in service then shows its
   sign-in page, and it does not cover the cross-product observations in #1735 (Bid stays signed in;
   Bid missing from the device list). Assert the sign-in form is shown after sign-out. Add a
   Bid-side check, or note it as manual verification on test.
4. P3 `drizzle-session-takeover.store.ts:135-143`: lineage rows re-inserted for the deleted record
   all get `createdAt = now`. Their original age is lost, so the 20-name eviction can drop a
   recent name instead of the oldest one. A product signed in under an evicted name falls back to
   the stale-hint refusal at sign-out. Carry `createdAt` in `SessionSnapshot.previousSids`.
5. P3 Two snapshot readers: `SessionTakeoverService implements SessionSnapshotReader`
   (`session-takeover.service.ts:104,113`), but `index.ts` wires `createSessionSnapshots(db)`
   (`create-device-sessions.ts:61`), a second store instance. `service.snapshotOf` is dead in
   production. Keep one of them.
6. P3 `changesTwoFactorState` (`:308`) does not cover `/two-factor/verify-otp`, which rotates the
   record the same way when two-step is not yet on. It cannot be reached today because no `sendOTP`
   is configured. Add it, or add a comment, so that turning on OTP later does not bring the bug back.
7. P3 There is a short window between Better Auth deleting the record and the re-bind. In that
   window a parallel sign-out from another product is refused as stale. This is transient, so a
   note is enough.

## Other rotation paths

- Password change with `revokeOtherSessions` deletes every record and revokes the subject's
  tokens by design, so it does not depend on lineage.
- Email change, backup-code verify, trust-device and sign-in two-step do not delete an existing
  record. The step-up goes through the normal take-over.
- No path is left broken today apart from finding 6.

## Migrations

None are needed (no schema change).

## Clean code

Matches the repo patterns: ports, a durable outbox, and failing closed before the library runs.
Apart from finding 5, the structure is fine.

## Final recheck

Verdict: SHIP

Rechecked at a1d96ff56. CI on this head was still running at the time of the recheck.

- 1 (P1) Fixed. `endOtherBrowsers` now tries to read the new record twice. If both reads fail, it
  logs `auth_rotated_session_unreadable` and queues all three jobs keeping the replaced (deleted)
  id. That ends this browser too, which is the safe outcome. In that case the first attempt runs
  the durable job itself, not Better Auth with the cookie, which is correct. Unit tests now pin
  three things: the safe behaviour, the second read, and that the jobs keep the new id when the
  second read succeeds.
- 2 Fixed. The integration test adds a phone browser with its own Bid session. It asserts that the
  phone session is revoked and that a sign-out delivery is queued for it. It also asserts that
  this browser's product stays live and is later ended by its own sign-out.
- 3 Fixed. After sign-out, X-05 now requires the sign-in email field to be shown. The cross-product
  check of Bid is still left to manual verification on test.
- 4 Fixed. Earlier ids keep their original `createdAt` when they are written back. Only the
  replaced id itself gets the current time.
- 5 Fixed. There is now one snapshot reader, and the unused service method is gone.
- 6 Fixed. `verify-otp` is handled like `verify-totp`, both when deciding whether the record is
  replaced and for the prior-session lookup.
- 7 Is now listed in the PR body as a known short race.

The fix does not break anything else I could find.

Remaining items (P3, do not block):

- The second read follows the first immediately, with no wait in between.
- The integration test mocks `removeOtherSessions`. The ending of the phone's sign-in record
  itself is therefore covered only by the unit tests; the integration test proves the product
  revocation.
