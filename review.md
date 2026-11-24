# Review: PR #1711, two-step policy on every path that issues an authorisation code

Reviewed head: `6e4caef6`. I then pushed one follow-up commit to the PR branch, `67342853` (see Finding 1).

Audit findings checked:
- `review-notes-audit-auth-account:audit.md`: P0-3 and P1-2.
- `review-notes-audit-bid-journey:audit.md`: its P1-2 is about the proxy reserve price and has nothing to do with this PR. That audit has no 2FA finding.

## Summary

The fix is in the right layer. There is now one gate decision, `createTwoFactorAuthorizeGate`, and it runs in two places:
- before Better Auth on a direct `GET /oauth2/authorize`;
- in `createAuthRequestHandler` on every response that carries an authorisation code, whichever endpoint produced it.

The second place is the one that matters. It sits where every code already passes, just before the code is bound to a session. So it also covers the resumed authorize after:
- password sign-in;
- the email link;
- the social callback;
- TOTP or backup-code verification;
- a passkey sign-in.

It also covers `POST /oauth2/consent`. It does not depend on a list of endpoints that could get out of date.

A refused code:
- is deleted from the verification store;
- is never bound, so the token exchange cannot redeem it;
- never reaches the client.

If the gate cannot decide, it fails closed with `server_error`.

The P1-2 early return is gone. A silent request now gets `interaction_required` through the existing branch.

The admin switch is still read on every evaluation: `readSubjectPolicyInputs` hits the database each time. When the switch is off, the gate decision is unchanged for non-Silver requests, so users without 2FA are not locked out.

The tests fail without the fix, and the whole `apps/auth` suite passes against real Postgres 16 and Redis.

One clean-code issue was mechanical and I fixed it on the branch: a duplicate verifier for a signed cookie. The other findings are low severity, already existed before this PR, and are follow-ups rather than blockers.

## Findings

1. **A second verifier for a security cookie. Fixed on the PR branch in `67342853`.**
   - **Where:** `apps/auth/src/container/issued-authorization-code-gate.ts:191` (head `6e4caef6`), plus the helpers `readCookie` and `verifySignedCookieValue` at the end of that file.
   - **Problem:** they re-implemented Better Auth's signed `oidc_login_prompt` check with `node:crypto`. `apps/auth/src/services/oidc-login-prompt.ts` already has `createOidcLoginPromptReader`, which the hosted pages use.
   - **Failure scenario:** two verifiers for the same issuer-signed cookie can drift apart. For example, one gets a signature-format or parsing change and the other does not. The gate would then trust a prompt value that the hosted pages reject, or the other way round. The existing reader is also stricter: it requires Better Auth's 44-character base64 signature.
   - **Fix:** the store now delegates to `createOidcLoginPromptReader(async () => (await internals()).secret)`. That removes 40 lines and keeps the `AuthorizationRequestStore` interface the same.
   - **Checked:** with a local scratch test (not committed) against the real `createAuth`:
     - The reader parses Better Auth's real cookie, including `client_id` and `acr_values`.
     - It returns null for a tampered value.
     - The full suite still passes.

2. **On consent, a Silver request loses `acr_values` (low; the gap already existed and the PR narrows it).**
   - **Where:** `issued-authorization-code-gate.ts:135`, the fallback that rebuilds the request from the stored code.
   - **Background:** Better Auth's stored code record has no `acr_values` or `prompt`. On `POST /oauth2/consent` the login-prompt cookie has already been expired by the after-hook, so the gate falls back to the stored record.
   - **Failure scenario:**
     - A client that uses explicit consent (`ws-mobile`), or any client with `prompt=consent`, asks for `acr_values=…silver`.
     - The person is signed out, signs in, and is resumed to the consent page. No code is issued at that point, so the gate does not run there.
     - The person accepts. The consent code is then checked without Silver.
     - If no staff or organisation policy requires 2FA for that person, they get a code without a second step.
   - **Impact:** limited.
     - The staff and organisation policy itself is still enforced, because it does not depend on `acr`.
     - The ID token honestly reports bronze.
     - No relying party asks for Silver today.
     - On `main`, consent had no gate at all.
   - **Fix (follow-up):** store the authorize request's `acr_values` with the consent code at the authorize step, for example under a key tied to the code hash, and read it in `authorizeParamsForIssuedCode`. Or refuse `acr_values` together with explicit consent until a relying party needs it.

3. **Refresh tokens are not re-checked against the policy (low and operational; behaviour from before this PR).**
   - **Where:** `/oauth2/token` with `grant_type=refresh_token`. Refresh tokens last 30 days (`AUTH_TIMINGS.oidcRefreshTokenExpiresSec`).
   - **Failure scenario:**
     - Before this deploy, staff without 2FA could get codes through the P0-3 path. The same happens when a super-admin turns the staff policy on later.
     - In both cases, existing grants for people without 2FA, and their `offline_access` refresh tokens, keep working until they expire.
     - Only new authorisations are gated.
   - **Fix:** this is an operational step, not a blocker for this PR. After the deploy, revoke the OIDC tokens of staff whose bound identity session has no `mfaCompletedAt`, or revoke all staff tokens. Separately, decide whether switching the policy on should revoke the tokens of people without 2FA.

## Nits

- `readResponseState` (`issued-authorization-code-gate.ts:149`) reads `state` only from `Location`, not from the `{ url }` / `{ redirectURI }` JSON body. It matters only in the stored-record fallback for a JSON response that is not a consent response, and that combination does not occur today. Use the same helper as `readAuthorizationCodeFromResponse` if this is touched again.
- The test "issues the code once the session has completed two-step verification" (`two-factor-policy-every-code.better-auth.test.ts:360`) marks the session as having completed 2FA directly. It does not go through `/two-factor/verify-totp` in the handler. I ran the full journey for an enrolled staff member in a scratch test (not committed): password sign-in, then TOTP verify through the real handler and stamp ordering, then authorize. It passed with a bound code. A permanent version of that test would protect the comment "after every stamp above".
- Every code-issuing response now runs the gate's database reads twice on a direct authorize (once in the middleware, once on the issued code). This cost is acceptable and is stated in the PR.
- Observation outside this PR's scope:
  - In the same memory-adapter harness, an enrolled 2FA user whose authorize resumes on password sign-in gets the sign-in JSON body, together with a `Location` header that points to the client's callback with `error=server_error`.
  - The cause is that the oidc-provider after-hook issues a code before the two-factor hook deletes the session. The handler's session lookup then fails, and it fails closed, as before.
  - I reproduced the same result on `origin/main`, so it is not a regression.
  - The hosted page then completes the flow by authorizing again after the verification, and I confirmed that path works on this PR. Still worth a browser end-to-end check.

## Checked and correct

- **P0-3:**
  - Resumed authorize after a password sign-in, both as a redirect and as a browser-fetch JSON response, sends the person to setup with no code. The code record is deleted and the session cookie is kept.
  - Consent continuation is gated.
  - Social callback, email link and passkey sign-ins all pass through the same handler point. A passkey stamps `mfaCompletedAt` before the gate, so passkey users pass. A social sign-in never counts as 2FA.
  - No code is issued outside `createAuthRequestHandler`. The only direct `auth.api.*` calls in `apps/auth` are `getJwks`, the backup-code calls and `linkSocialAccount`, and none of them sets a session.
- **P1-2:** the early return is removed, and `prompt=none` with Silver gets `interaction_required` with `state`. The stored-record fallback cannot be silent (a silent request with no session gets `login_required` from Better Auth before any code), so silent requests are always evaluated from their real parameters.
- **Which request the gate checks:**
  - It uses the direct URL or the signed login-prompt cookie only when `client_id` and `redirect_uri` match the stored code. Otherwise it uses the stored record.
  - It removes `login` from `prompt` the same way Better Auth does.
  - The cookie name has no prefix (`ctx.setSignedCookie("oidc_login_prompt", …)` in Better Auth 1.6.22), so it reads the same in production.
- **Admin switch:**
  - The requirement is read per evaluation through `readSubjectPolicyInputs`.
  - When the switch is off, both the resume and the direct authorize issue a code.
  - The `requirementForClient` LAX Account exemption is unchanged: organisation-only requirements are exempt, staff requirements never are.
  - No lock-out: when nothing is required and Silver is not requested, the gate passes before it reads enrolment. The only new refusal while the switch is off is a silent Silver request from a session without 2FA, which is correct and is asked for by no relying party.
- **Enrolled users (no regression):** sign-in, then `/two-factor/verify-totp` (stamped before the gate), then authorize: the code is issued and bound. Checked with the scratch test above.
- **Refusal path:**
  - `replaceAuthorizationResponseTarget` keeps the status and `Set-Cookie` and drops `content-length`.
  - It handles both `Location` and the JSON redirect keys, and otherwise falls back to `server_error`.
  - A failure to discard the code is logged and is safe, because the code is unbound and never sent.
  - Errors inside the gate fail closed.
- **Design:**
  - The gate is pure (`params` and `subject` in, outcome out), with injected `sessions`, `readRequirement` and `readEnrolment`.
  - The Drizzle wiring stays in `container/` and `infrastructure/`, and `lint:layers` passes.
  - One instance is built in `index.ts` and shared by the middleware and the handler.
  - The comments and naming match the surrounding modules.
- **Tests fail without the fix.** Locally reverted and never pushed:
  - With the issued-code gate's refusal turned off, 4 of 9 tests fail in `two-factor-policy-every-code.better-auth.test.ts`: resume, fetch, consent, and the 2FA-completed case. The last fails because the resumed code would also be bound.
  - With the silent + Silver early return restored, the 2 new silent-Silver tests in `two-factor-authorize-gate.middleware.test.ts` fail. So do the 2 `prompt=none` Silver cases in the better-auth suite.
- **Integration tests against real Postgres:**
  - `two-step-policy-after-social-reset.integration.test.ts` runs the Drizzle enrolment reader and the real gate.
  - `session-takeover.integration.test.ts` passes.
  - The new end-to-end suite uses Better Auth's memory adapter on purpose. The verification-store calls it relies on (`findVerificationValue`, `deleteVerificationByIdentifier`) are adapter-neutral `internalAdapter` methods.

## Commands run

```text
pnpm install --frozen-lockfile
# Postgres 16 + Redis 7 local; DATABASE_URL=postgresql://postgres:postgres@localhost:5432/auction_ci, REDIS_URL=redis://127.0.0.1:6379
pnpm turbo run build --filter=@auction/db... && pnpm --filter @auction/db db:migrate && pnpm --filter @auction/db db:roles
pnpm turbo run build --filter=@auction/auth-app^...
(cd apps/auth && pnpm exec vitest run --maxWorkers=2)        # PR head 6e4caef6: 166 files / 1891 tests passed (integration included)
# revert-to-prove (local only): neutralised issuedCodeGate refusal → 4 failed; restored silent+Silver early return → 2 failed in middleware test + 2 failed in better-auth suite
# scratch (not committed): enrolled staff password → verify-totp → authorize = bound code; same harness on origin/main for the pre-existing observation
# scratch (not committed): login-prompt reader parses Better Auth's real cookie, rejects tampered value
pnpm exec biome check apps/auth                               # clean
pnpm --filter @auction/auth-app typecheck                     # clean
pnpm -s lint:<each of 22 lint:* scripts>                      # all exit 0
node scripts/lint-queue-registry.mjs                          # exit 0
(cd apps/auth && pnpm exec vitest run --maxWorkers=2)        # after 67342853: 166 files / 1891 tests passed
```

Verdict: SHIP
