Verdict: FIX FIRST

# PR #1738 review: reset the passwords of already-seeded test accounts

## Proved against real Postgres 16
Fresh database, all migrations, legacy demo seed and check accounts with the local password,
fixture sessions, tokens, Shop sessions and RP sessions for two seeded users and one non-seeded
user, mark switched to `test`, run with `APP_ENV=test`:

- No secret: refused, nothing written.
- Dry run: counts only; account hashes, sessions, tokens and Shop sessions identical before and after.
- Real run: 33 users found (a mixed-case `User2@LAX.Bid` included), 33 hashes replaced. Each new
  hash verifies with the secret and no longer with the local password (same
  `@better-auth/utils/password` scrypt format the issuer uses). Identity sessions and
  `oauth_access_token` rows (access and refresh) deleted, Shop sessions invalidated. The
  non-seeded user was not touched. A second run changes nothing more.
- But: `oidc_rp_session.revoked_at` stays null, no `oidc_backchannel_logout_delivery` row is
  queued and no `user.credential_changed` event is written.

Schema, column names, hashing, guard, transaction (savepoint inside the CLI transaction),
idempotency, logging (counts only) and the workflow (environment `test`, secret from
`secrets.*`, owner URL masked) are all correct.

## Findings

1. P1. RP sessions are not ended
   (`packages/db/src/seed/shared/reset-seeded-passwords.ts:83-107`). Bid web, LAX Account and
   LAX Admin keep their own Redis sessions. Back-channel logout is how those sessions end; the Bid
   API's SSF receiver says so (`apps/api/src/infrastructure/drizzle-bid-ssf-receiver.ts:123`).
   Token exchange checks only the JWT signature and whether the subject is active
   (`apps/auth/src/infrastructure/token-exchange-adapters.ts:96-131`). Failure: someone already
   signed in as `admin@lax.bid` with the public password keeps full Bid admin API access. That
   lasts until their identity access token expires (15 min), plus up to 15 min on cached resource
   tokens. Their Redis session stays authenticated until a refresh fails. The password-reset path,
   `createPasswordResetSessionRevoker` (`apps/auth/src/container/create-auth-issuer.ts:39-64`), does
   more: it deletes sessions, retires browser markers and publishes `user.credential_changed` in one
   transaction. Then it calls `logout.revokeSubject`, which revokes `oidc_rp_session` and queues a
   back-channel delivery to every RP.
   Fix (cleanest): move the runner into apps/auth as an identity maintenance command and compose
   the existing pieces. Use the credential repository `updatePassword`, then
   `createPasswordResetSessionRevoker`, which already calls `revokeSubject` unconditionally. Keep the
   `oauth_access_token` delete (refresh tokens). Shop and Art sessions then end through their
   back-channel receivers, so packages/db no longer writes identity- and Shop-owned tables. Keep the
   seed guard and `seededAccountEmails()` as inputs.
   Minimum fix if it stays in packages/db: in the same transaction, revoke `oidc_rp_session` for
   the ids, insert `oidc_backchannel_logout_delivery` rows (the same shape as
   `DrizzleRpLogoutRepository.revokeAndEnqueue`), publish `user.credential_changed` through the
   outbox, and add an integration test against Postgres.

2. P2. Things an attacker could have planted are not reported. An attacker who used the public
   password could have added a passkey, TOTP, a linked Google or Apple login, or staff grants.
   None of these goes away with a password change. The dry run should count `passkey`, `two_factor`
   and non-credential `account` rows for the seeded ids, so the owner can review them.

3. P3. Known-browser markers are not retired and no `user.session_revoked` events are written.
   The only effect is on new-device emails and the Account device list; the fix in 1 covers both.

## Email list
47 addresses, all synthetic `@lax.bid`: the legacy demo users, the demo top-up and demo-full
people (staff included) and the check accounts. Every e2e and check login used against test is on
the list. The local-admin-staff seed and the Shop acceptance and staff-operations seeds create no
identity users. Identity acceptance users are per-run `+lax-` addresses that get cleaned up. The
worker probe user has no password. No real person is at risk; lookup is case-insensitive.

## Final recheck

Verdict: SHIP

Rechecked at commit 11c3e211c. The reset is now an identity maintenance command in apps/auth that
uses the issuer's own pieces.

What I ran on Postgres 16 (fresh database, all migrations, legacy demo seed and check accounts,
fixtures for identity sessions with device hashes, refresh tokens, relying-party sessions for Bid
and Account with back-channel logout addresses, one relying-party session whose identity session
is already gone, and one non-seeded user):

- Guard, before anything is written: a local database is refused, `APP_ENV=production` is refused,
  a host containing "prod" is refused, and so are a missing secret, the local password and a short
  value. A snapshot of the database was identical before and after these attempts.
- Dry run: nothing written. The extra-access line prints (passkeys 0, two-step 0, linked 0,
  staff markers 12).
- Real run: 33 seeded accounts found, including a mixed-case email. Every new hash verifies with
  the secret and fails with the local password. Identity sessions and refresh tokens are gone.
  Every relying-party session is revoked, including the one with no identity session left. One
  back-channel logout delivery is queued per relying-party session. Browser markers are retired.
  `user.credential_changed` is written to the outbox once per account. The non-seeded user's
  session, token and relying-party sessions are untouched. A second run ends nothing more.
- Tests: `reset-account-passwords.integration.test.ts` runs, not skipped (2 passed). The apps/auth
  container tests (235 passed), the guard tests (8 passed) and the apps/auth typecheck are clean.
- Issuer behaviour: `createPasswordResetSessionRevoker` was moved without any change and is still
  what the issuer uses for `revokeAllSessions` (`create-auth-issuer.ts:163`).
- Workflow: the script's imports load with only the identity packages built, which I proved by
  running it against an unmarked database right after that build. `DATABASE_URL` is the masked
  owner address, `APP_ENV=test`, and the secret comes from the `test` environment.
- Staff two-step now Required on test: no conflict. The reset never touches `two_factor` or the
  policy; it only reports two-step setups.

Earlier findings 1 to 3 are fixed. Remaining notes, none blocking:

- P3: each account is now its own set of steps (update the password, end its sign-ins), not one
  transaction. A failure partway leaves some accounts reset; running it again finishes the job.
- P3: every run publishes `user.credential_changed` again for each account, even when nothing
  changed. This sends no email; it only queues SSF events again.
- Cosmetic: one comment line in `worker-task-test.yml` (the "Reset seeded passwords" comment) is
  longer than its neighbours.
