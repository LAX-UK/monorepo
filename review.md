# Review: #1723 — auth-routing control-character `next` cases (R-AA4)

## Summary

The PR adds three `@smoke` cases to `apps/web/e2e/auth-routing.spec.ts`. Each one opens `/login?next=<value with an encoded CR/LF or tab>` and asserts that the URL it lands on contains neither `evil.example` nor a raw control character. The cases are tidy and run green, but **they cannot fail**. The hosted sign-in redirect never carries `next` in its URL, not even a valid one, so the assertions hold whether or not the control-character fix from #1712 is in place. The plan row R-AA4 asks for an e2e case that would catch a regression of that fix, and this one does not.

## Findings

1. **The new assertions are vacuous: `next` is never in the landed URL** — `apps/web/e2e/auth-routing.spec.ts:54-58`
   - *Failure scenario:* I probed the seeded stack with `/login?next=/sales/zzprobe` (a valid path). It lands on `http://localhost:3003/login?response_type=code&client_id=lax-bid-web&redirect_uri=…&state=…&nonce=…&code_challenge=…`, and `zzprobe` is nowhere in the URL and in no cookie the page can read. The BFF keeps `next` on the server side and ties it to `state`. If `safeNextPath` regressed and accepted `/%0d%0a//evil.example`, the landed URL would be exactly the same, so all three cases would still pass.
   - *Fix:* assert where the person ends up after `next` is resolved, and add a positive control so the test proves it can see `next` at all. The repo already has a route that does this: `/auth/post-login?next=…` with a signed-in session. Against the seeded stack, using the client's saved state:
     - `next=%2Fwatching` → `/watching` (control: valid `next` is followed)
     - `next=/%0d%0a//evil.example`, `next=/%09/evil.example`, `next=/sales/%0Afoo` → `/bids` (the default; unsafe `next` dropped)

     Suggested shape: a `test.describe` with `test.use({ storageState: roleAuthState.client })` (or the `clientSession` helper). It should `page.goto('/auth/post-login?next=…')` and then `await expect(page).toHaveURL(/\/bids(\?|$)/)` for the three unsafe values, plus `toHaveURL(/\/watching/)` for the control. That needs the `setup-client` state. `public-chromium` has no setup dependency, so either give the cases a describe that runs where client state exists, or sign in through `clientLogin`. Keep `@smoke` so the PR gate still runs them. An alternative is to complete the hosted sign-in with the seeded client from `/login?next=<unsafe>` and assert the final page is the default destination.

## Nits

- Line 54: the `waitForURL` pattern also matches the starting page (`http://localhost:3000/login?next=…`). Today `page.goto` follows the server redirect chain to the issuer, so this is fine. If `/login` ever redirects on the client side, the assertions would run on the test's own input and fail (`decodeURIComponent` restores `evil.example`). Finding 1's `toHaveURL` on the final destination removes this too.
- `docs/design/bid-auth-e2e-test-plan.md` R-AA4 now says the smoke spec "drives three control-character cases … (written)". Once finding 1 is fixed, say where the check lands (post-login destination) so the next reader knows what it proves.
- The cases mix `%0d%0a`/`%0A` casing. That's harmless, but one style would read better.

## Checked and correct

- Tier tag `@smoke` is inherited from the existing describe, so the PR browser gate (`test:e2e:pr`, `--grep "@smoke|@roles"`) runs the cases. The spec routes to `public-chromium` only (`check-e2e-project-routing` ok).
- `flushAuthRateLimits()` in the existing `beforeEach` covers the three extra hosted-auth visits. There are no fixed sleeps, and the test skips cleanly without `PLAYWRIGHT_E2E`.
- No personal data: `evil.example` is a reserved example domain. No Stripe involvement and no test data to clean up.
- The values chosen do exercise the #1712 rule (CR/LF and tab inside `next`). The idea is right, but the observation point is wrong.

## Commands run

Seeded local stack built like `e2e-stabilization.yml`: Postgres 16 and Redis 7, `db:migrate`, `db:seed:local`, `db:roles`, `db:configure-oidc-clients`, and a turbo build of api, auth-app, web and ws, all started on ports 3000-3003. Auth states came from `scripts/ci/prepare-e2e-auth-states.mjs`, with `PLAYWRIGHT_AUTH_PREPARED=1`.

- `playwright test e2e/auth-routing.spec.ts --no-deps --workers=1 --trace off` → 7 passed
- Probe of `/login?next=/sales/zzprobe` and the three unsafe values → identical issuer URLs with no `next` (finding 1)
- Probe of `/auth/post-login?next=…` with the client's saved state → `/watching` for the control, `/bids` for each unsafe value
- `pnpm check:e2e-tags` (tags and project routing) → ok
- `pnpm check:e2e-portfolio` → ok (48/50)
- `pnpm typecheck` → ok
- `biome check e2e/auth-routing.spec.ts` → ok

Local note: the repo's pinned Playwright expects browser build 1193 and the container has 1243, so the run used `PLAYWRIGHT_BROWSERS_PATH` pointing at links to the installed Chromium. The repo was not changed for this.

Verdict: FIX FIRST

## Fixes after review

- Finding 1 (vacuous assertions): replaced the three `/login?next=` cases with a `@smoke` describe that uses the saved client session and opens `/auth/post-login?next=…`. Three control-character values (encoded CR/LF, tab, line break in a normal path) must land on `/bids`; a valid `next=/watching` is followed as the positive control. The describe skips cleanly without `PLAYWRIGHT_E2E` or the prepared client state, as `identity-onboarding.spec.ts` does.
- Nits: the `waitForURL` that matched the starting page is gone; the plan row R-AA4 now says the check sits at the post-login destination; encoded values use one casing.
- Checked locally on the seeded stack: `auth-routing.spec.ts` 8 passed, twice in a row; `check:e2e-tags`, `tsc --noEmit` and `biome check` clean.

## Final recheck

Checked only finding 1, the nits and the "Fixes after review" section, at `edc0fd35` (merge base `5f544eb2`). Seeded local stack built as in `e2e-stabilization.yml` (flags off), with sessions from `prepare-e2e-auth-states.mjs` and `PLAYWRIGHT_AUTH_PREPARED=1`.

- **Finding 1 is fixed.** The new `post-login next resolution @smoke` describe uses the saved client session and opens `/auth/post-login?next=…`. The three control-character values must land on `/bids` on the web origin, and `next=%2Fwatching` must land on `/watching`. I probed the route by hand to confirm the cases can fail: `next=/sales/foo` goes to `/sales/foo`, but `next=/sales/%0A/foo` goes to `/bids`. So the destination depends on the control character, and a regression in `safeNextPath` would send the third case elsewhere and fail it.
- The skip guards (`PLAYWRIGHT_E2E` off, or no client state file) behave as stated. In the PR gate, `run-pr-browser-gates.mjs` prepares the sessions before `test:e2e:pr`, so the describe runs there and is not skipped. It keeps `@smoke` and still routes to `public-chromium` only.
- Nits: the `waitForURL` that also matched the starting page is gone, the encoded values use upper case throughout, and plan row R-AA4 now says the check is at the post-login destination.
- `playwright test e2e/auth-routing.spec.ts --no-deps --workers=1 --trace off`: 8 passed, then 8 passed again on the second run.
- `pnpm lint:e2e-tags` (tags and project routing): ok. `tsc -p apps/web/tsconfig.json --noEmit`: ok.

Nothing remains from the review.

Verdict: SHIP
