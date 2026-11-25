Verdict: SHIP

# Review of PR #1743: staff two-step sign-in and forced enrolment complete authorize

Head reviewed: 503e99a8d (on top of main a1ab62db9). Independent read; no code changed on the PR branch.

## 1. Root cause: confirmed

- better-auth 1.6.22 writes the session cookie with `ctx.setSignedCookie` (`better-auth/dist/cookies/index.mjs:123`). better-call's `signCookieValue` (`better-call/dist/crypto.mjs:27`) makes it `encodeURIComponent(token + "." + base64(HMAC-SHA256))`.
- The token is `generateId(32)`, letters and digits only (`better-auth/dist/db/internal-adapter.mjs:182`, `@better-auth/core/dist/utils/id.mjs`). It never contains a dot, so splitting at the first dot is exact.
- `createDrizzleSessionStampStore` (`packages/identity-db/src/adapters/drizzle-session-stamp-store.ts:14-42`) updates `WHERE session.token = $1`. On main the signed value matched no row, and nothing reported it.
- Proved against Postgres 16 with all migrations. A scratch test serialised a real signed cookie with better-call's `serializeSignedCookie`, inserted a session row and ran `stampMfaCompletedFromResponse` and `stampLastPasswordAuthFromSignInResponse` through the real Drizzle store. With the PR, `mfa_completed_at`, `last_password_auth_at` and `amr = {password}` were written. With the fix reverted, all three stayed null or empty.
- The helper has been wrong since it was written in May (004b101afa). None of the four stamps has ever been written on any environment.

### Is stripping the signature safe?

Yes. The value is never read from the request. It is read only from the `Set-Cookie` of the response that Better Auth produced in the same request: verify-totp/verify-backup-code at `apps/auth/src/container/create-auth-request-handler.ts:189-198`, social callbacks at `:214-217`, passkey verify at `apps/auth/src/container/passkey-request-policy.ts:202-209`, and email sign-in at `apps/auth/src/container/mount-oidc-routes.ts:560`.

- Each stamp runs only on `response.ok` (or `< 400`) for those paths.
- The only cookie the issuer appends itself is the device marker (`device-session-hook.ts:120`), and that runs after the MFA stamp.
- A client cannot get a forged token into that header, so checking the HMAC would add nothing.
- Better Auth does the same thing in its own oidc-provider after-hook: `split(".")[0]` on the response cookie (`better-auth/dist/plugins/oidc-provider/index.mjs:216`).
- A clearing cookie (`session_token=; Max-Age=0`) does not match the regex (`[^;,]+`). The 2FA-challenge sign-in response therefore stamps nothing. Verified.

## 2. Impact audit: readers of the never-written stamps

On main every reader failed closed. Nothing was silently weaker; features were broken or degraded. The PR fixes each one.

| Reader | Behaviour on main (stamp always null) | After PR |
|---|---|---|
| `apps/auth/src/infrastructure/two-factor-authorize-gate.middleware.ts:134` / `packages/auth/src/two-factor-requirement.ts:58` (staff and org policy, `acr_values=silver`) | Never passed. The staff Required policy locked staff out. | Passes after TOTP, backup code or passkey. |
| `packages/auth/src/silver-acr-step.ts:8` | Never passed | Passes |
| `apps/auth/src/services/oidc-session-claims.ts:28-38` (ID token `acr`/`amr`) | `acr` always bronze; `amr` `["pwd"]` never emitted (absent), passkey never `hwk` | Correct claims |
| `apps/account/src/server/domain/account-overview.vm.ts:44` (`signedInWithAuthenticator`) | Always false | Correct |
| `apps/shop-admin/src/server/application/complete-staff-login.ts:80` (`acr`) | Always bronze | Correct |
| `apps/api/src/middleware/require-recent-password-auth.ts:82` | Always 403 `recent_auth_required` until the explicit step-up (`identity-operations` stamps by session id, which works) | A fresh password sign-in counts as recent, so fewer prompts. This is the intended behaviour. |
| `apps/api/src/services/staff-step-up.service.ts:36-39` | `max(createdAt, lastPasswordAuthAt ?? 0)`, so `createdAt` carried it | Unchanged in practice |
| `apps/auth/src/services/account-identity.service.ts:140`, `subject-export/.../sign-in-and-security.category.ts:109` ("signed in with" from `amr`) | Always empty | Filled |

### Behaviour changes after deploy

- Sessions that already exist stay unstamped, so a staff member or a silver request sees the two-step page once more. That is correct.
- Passkey sessions now satisfy the staff Required policy. This is by design (D35 / passkey = both factors).
- No reader relied on the broken state.

## 3. Tests run (local Postgres 16 in Docker, all migrations + `db:roles`, `DATABASE_URL` set)

- `apps/auth`: 172 files, 1942 passed, 14 skipped (Redis-only).
- `packages/auth`: 720 passed.
- `packages/identity-db`: 33 passed.
- Fix reverted (`return token;`) and `@auction/auth` rebuilt: `counts the new record as two-step verified…` and `lets an enrolled staff member through authorize…` both fail, and so does my real-DB scratch proof. With the fix restored, all pass.
- `keeps this browser signed in and ends the person's other browsers` passes with or without the fix. It is a #1739 regression guard, not a test of this fix. That is fine.
- CI (`gh pr checks 1743`): 41 pass, 2 skipping (art-browser-gates, home-lighthouse; path-filtered). Nothing failing.

## Findings

1. **P2, pre-existing, separate from this PR.** An enrolled user whose sign-in request lacks `Sec-Fetch-Mode: cors` gets `server_error` "Authorization request could not be completed" instead of the two-step page.
   - Reproduced in the issuer harness. With no header, or with `navigate`, the response is a redirect to the client with `error=server_error`. With `cors`, the response is `{twoFactorRedirect:true}`.
   - Mechanism: the twoFactor plugin replaces the session with a `two_factor` cookie. Better Auth's oidc-provider after-hook (`better-auth/dist/plugins/oidc-provider/index.mjs:207-231`) then still runs `authorize` with `ctx.context.newSession` and mints a real authorisation code for the user before the second factor. It throws a redirect for any request that is not `sec-fetch-mode: cors` (`oidc-provider/authorize.mjs:16-21`).
   - Our handler finds no session for that code and fails closed (`apps/auth/src/container/create-auth-request-handler.ts:233-235`). It strips the code, so nothing leaks.
   - In `cors` mode the code is also minted, but the twoFactor JSON body hides it. An orphaned code row stays for 10 minutes. It is bound to a deleted session and never disclosed.
   - Real users: the hosted login and confirm pages use `fetch` (`packages/auth/src/hosted-auth/browser/login.entry.ts:68`, `confirm.entry.ts:30`). Current Chrome, Firefox and Safari 16.4+ send `cors`, so test users on modern browsers are not affected. Safari/iOS before 16.4, or proxies that strip Fetch-Metadata headers, would see an auth_failed loop for any 2FA-enrolled user.
   - Fix: on the issuer, when a sign-in response carries the twoFactor challenge (the `two_factor` cookie set and the session cookie cleared), return the `twoFactorRedirect` JSON and do not let the oidc redirect through. Alternatively, normalise `sec-fetch-mode` for JSON `POST /sign-in/email`. Either way, delete the orphaned code (or stop the oidc after-hook running when the twoFactor hook has returned).
2. **P3.** A two-step user's session never gets `last_password_auth_at` or `amr` `password`. The password response has no session cookie, and verify-totp stamps only `mfa_completed_at`. As a result `require-recent-password-auth` still prompts right after a password+TOTP sign-in, and "signed in with" stays empty for those users. Follow-up: stamp the password fact on a successful 2FA verify when the challenge came from email/password.
3. **P3, tests.** No test runs the real Drizzle stamp store against a real Better Auth `Set-Cookie`. The issuer test's mock (`r.token === token`) mirrors it, and the unit test pins the format. A small DB-gated integration test in `packages/identity-db` would lock it (the scratch test above is about 25 lines).
4. **P3, SOLID.** There are two parsers of the session `Set-Cookie`: `packages/auth/src/stamp-last-password-auth.ts:3-19` and `apps/auth/src/container/better-auth-session-cookies.ts:92-100`. The second returns the signed value and has its own clearing-cookie rule. Later, one shared reader should return the unsigned token. Not blocking.

The change is small, correct and safe. Ship it.
