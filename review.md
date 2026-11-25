Verdict: SHIP

## PR 1745 review

Head reviewed: 64a21108e (fix/auth-stamp-follow-ups). It is 1 commit behind main and merges cleanly. CI: 41 pass, 2 skipping (art-browser-gates and home-lighthouse, both path-filtered).

This PR follows up the #1743 review. It reorders the plugins, stamps the password after the code, shares one session-cookie reader and adds a DB-gated stamp-store test.

### Plugin reorder (`packages/auth/src/plugins/jwt-oidc.ts:99-102`)

- The only plugins swapped are twoFactor and oidcProvider, which were adjacent. In better-auth 1.6.22 each has exactly one hook, and both are after-hooks:
  - twoFactor's hook runs only on `/sign-in/email`, `/sign-in/username` and `/sign-in/phone-number` (`two-factor/index.mjs:191-192`).
  - oidcProvider's hook runs on every path, but acts only when the `oidc_login_prompt` cookie is present and a session cookie is set (`oidc-provider/index.mjs:203-231`).
- On every other path twoFactor does nothing, so the order makes no difference there. That covers consent, prompt, passkey, social, magic link, Confirm it's you/reauth, the org two-step gate, the device-session hook and back-channel logout. None of the other plugins moved relative to these two.
- On a password sign-in by an enrolled person, the session cookie is now cleared before the OIDC hook runs, so no early code is minted. Confirmed: no code rows exist after the sign-in, with or without `Sec-Fetch-Mode`.
- After a correct code, the hosted page still goes back to authorize and gets its code (`continue.ts` handles `url`). No authorisation code is captured from the verify response itself.
- Two new tests ("no Fetch-Metadata header" and "a page navigation") fail with the reorder reverted, so they genuinely test it.

### Full suite on Postgres 16 (all migrations and `db:roles`, `DATABASE_URL` set)

- `apps/auth`: 1952 passed, 1 failed, 14 skipped (the skips need Redis). `packages/auth`: 724 passed.
- The one failure is `src/infrastructure/backup-code-at-rest.integration.test.ts:193`, "gives exactly one session when one code is used twice at the same time". It hits the default 5 s timeout (5005 to 5140 ms).
- It is a timing flake, not a real failure:
  - Run alone it passes 3 out of 3 times, with about 2.8 to 3.8 s of test time.
  - In the full suite it also fails with the plugin reorder reverted.
  - It drives Better Auth directly: 8 rounds of sign-in, enrolment and two parallel sign-ins with password hashing. That is CPU-bound, so it slows down when 173 files run in parallel.
- Fix: give the test an explicit timeout (for example 20 000 ms), or cut the rounds to 3.

### Password stamp after the code (`apps/auth/src/container/create-auth-request-handler.ts:201-207`)

- A wrong code gets 401 and stamps nothing, because the stamp sits inside the `response.ok` block. Verified.
- Only the password sign-in paths ever set the challenge cookie (twoFactor hook matcher above). Social, magic link and passkey sign-ins never do, so a real challenge always comes from a password.
- **P3:** `carriesTwoFactorChallenge` (`better-auth-session-cookies.ts:88-92`) checks only that the cookie is present. It does not check the signature, and it does not check that Better Auth actually took the challenge path. Better Auth uses the existing session whenever there is one (`verify-two-factor.mjs:14`).
  - Reproduced: during enrolment, a signed-in user with a stale or forged `__Secure-better-auth.two_factor=x` cookie had the password stamped on the new session.
  - Impact is limited to that person's own session. Password users must give their password at `/two-factor/enable` anyway, and `require-recent-password-auth` treats people without a password as "no credential". So no step-up is bypassed. The risk is a wrong "password" in `amr` and "signed in with" for someone who has no password (`allowPasswordless`).
  - Fix: decide from the response, not the request. Better Auth expires the `two_factor` cookie only in the challenge path (`verify-two-factor.mjs`, in `valid()`). Alternatively, require that the request carried no session cookie.
  - Also add a test that proves no password stamp on the enrolment path.

### Shared cookie reader (`packages/auth/src/session-cookie.ts`)

- It handles signed and unsigned values, percent-encoded and plain values, the `__Secure-` prefix, skips clearing lines (an empty value or `Max-Age=0`) and finds a later line that sets the cookie. All of these are tested in `session-cookie.test.ts`.
- `device-session-hook.ts:85-90` now compares the unsigned request token with the unsigned response token. That is the same comparison as before, so behaviour is unchanged.
- Nothing puts the unsigned value back into a `Cookie` header. `headersWithResponseSessionCookie` keeps the raw signed line.

### Overlap with fix/two-step-change-keeps-current-session (not pushed yet)

- The files overlap: `create-auth-request-handler.ts` (the verify block next to `endOtherBrowsers`) and `two-factor-policy-every-code.better-auth.test.ts`. Expect conflicts in both; whichever lands second rebases.
- Watch one semantic trap: `readResponseSessionToken` and `readRequestSessionToken` now return the unsigned token. That is correct for `session.token` lookups. A cookie header rebuilt from them would fail the signature check, so use `headersWithResponseSessionCookie` for that.
