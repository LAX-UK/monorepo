# Review: PR #1712, BFF rate limits keyed per visitor and control characters rejected in next/returnTo

Reviewed head: `063e6c6d` (`fix/bff-visitor-ip-and-next-redirect`), base `8b428be1` (main).
Audit inputs: `review-notes-audit-auth-account:audit.md` (P0-2, P1-1, P1-5) and
`review-notes-audit-bid-journey:audit.md`. The bid-journey P0-2 and P1-1 are different issues
(proxy row in bid responses, equal-max bid ordering), and this PR does not touch them.

## Summary

The core P0-2 fix is in the right layer and is small. The BFF route now sends the visitor address
with the shared token on every proxied call, not only `/time`. The API trust rule is unchanged
and stays strict: it accepts the header only when the peer is in `API_TRUSTED_PROXY_CIDRS`, the
token matches (timing-safe), and the address parses. A browser cannot forge the header through the
BFF, because the BFF works from an allowlist and then overwrites the two headers. When no visitor
address can be read, the call falls back to the web server's own bucket, so limits still apply.

The P1-1 fix hardens `isSafeNextPath` (web), `safeRelativeReturnPath` (identity-rp, used by
account, shop, shop-admin and art) and the `packages/auth` hosted helpers. It adds a final
origin assertion. The regression tests fail against main.

Two things stop me from calling it done:

- One redirect-target parser in `packages/auth` was missed.
- The web server sends the token unnormalised, while the API normalises it. A whitespace or quote
  difference in the secret then turns the P0-2 fix off silently, and both new start-up checks
  still pass.

There is also a deployment gap in `docker-compose.prod.yml`, which the PR edits. The audit's
second P0-2 bullet (key bearer requests per session or subject) is acknowledged in the PR and
left open.

## Findings

1. **`isSafeMagicLinkNextPath` was not hardened; it is a fourth `next` parser in auth.**
   `packages/auth/src/magic-link-callback.ts:2-30`
   - It accepts a raw tab or newline between leading slashes, a raw NUL, encoded and
     double-encoded control characters, and double-encoded `//` (`/%252F%252F…`).
   - It is the gate for `extractNextFromCallbackUrl` (`packages/auth/src/two-factor-enforcement.ts:51-60`,
     which builds the `/two-factor?next=` challenge URL) and for `buildMagicLinkSetPasswordCallbackUrl`
     (`magic-link-callback.ts:32-41`, which puts `next` into the web set-password callback).
   - **Failure scenario:** today every sink re-checks the value. Web's `isSafeNextPath` now
     rejects it, and issuer continue URLs are origin-allowlisted, so I found no live open
     redirect. But the review criterion was that every `next`/`returnTo`/`callbackURL` parser in
     web, account and auth rejects control characters and encoded tricks, and this one does not.
     The next consumer that trusts it, such as a two-factor page that honours `next`, inherits
     the P1-1 bug.
   - The PR description says auth is covered through `isSafeHostedReturnPath`. However, that
     helper and `resolveHostedReturnUrl` have no production caller; only tests import them (see
     Nit 2).
   - **Fix:** give `isSafeMagicLinkNextPath` the same three checks: raw control characters,
     control characters plus `//` and `\` after each decode step, and the final origin assertion.
     Sharing the private helper inside `packages/auth` is enough. Add the same table of cases to
     its test.

2. **Web sends the token raw, but the API normalises it, so a near-miss secret silently brings
   back the shared bucket.**
   `apps/web/src/lib/http/visitor-ip.server.ts:14`, `apps/web/src/lib/http/client-ip-token-config.ts:18`,
   `apps/api/src/env.ts:32-45` and `:448`
   - The API reads `API_SSR_CLIENT_IP_TOKEN` through `trimEmptyToUndefined`, which trims and
     also strips one pair of surrounding quotes.
   - The web start-up check trims before checking the length, but `visitorIpHeadersFor` sends
     `process.env.API_SSR_CLIENT_IP_TOKEN` exactly as stored.
   - **Failure scenario:** the secret is stored on web with a trailing newline, or quoted in a
     `.env` file. Both services start. Every BFF and SSR request then carries a token that does
     not match byte for byte, so the API ignores the visitor header. All bidders are back on one
     bucket per path, which is exactly P0-2, and nothing logs it.
   - **Fix:** normalise the token on web the same way the API does, in one helper used by both
     the assert and `visitorIpHeadersFor`. Alternatively, make the web assert reject a value that
     is not already normalised. Add a test that a padded token is either sent normalised or
     refused at start-up.

3. **`docker-compose.prod.yml` now requires the token, but the API never trusts the token there.**
   `docker-compose.prod.yml:108-113` and `:276-281`, `apps/api/src/middleware/client-ip.ts:63-69`,
   `nginx/nginx.conf:161-162`
   - The API accepts `x-lax-client-ip` only when the TCP peer is in `API_TRUSTED_PROXY_CIDRS`.
     That setting defaults to `10.0.0.0/8`, and the compose file does not set it.
   - The compose file declares no network, so web reaches `http://api:3001` from Docker's
     default bridge address pools (172.16/12 or 192.168/16). Those are outside the default range.
   - **Failure scenario:** in this topology the new requirement passes, but every BFF call is
     still keyed on the web container's address. The fix is a no-op there, and the compose file
     now implies otherwise.
   - If someone "fixes" this only by widening the CIDRs, a second problem appears. nginx does not
     overwrite client-sent `DO-Connecting-IP` or `CF-Connecting-IP`, and the web resolver believes
     `DO-Connecting-IP` first (`peerBehindTrustedProxy`). Visitors could then choose their own
     rate-limit key.
   - **Fix:** do one of the following:
     - give the compose network a fixed subnet, set `API_TRUSTED_PROXY_CIDRS` to it, and have
       nginx set `DO-Connecting-IP`/`X-Real-IP` from `$remote_addr` (and clear `CF-Connecting-IP`)
       on the web location;
     - or state in the compose file that it does not give per-visitor API limits.
   - App Platform is the real production, and there the same requirement holds: web's egress
     address as seen by the API must be inside `API_TRUSTED_PROXY_CIDRS`. Add that to the P1-5
     follow-up list the PR already names for the cutover doc.

4. **Requests with a bearer token are still keyed per address (P0-2's second fix bullet).**
   `apps/api/src/middleware/rate-limit.ts:38-41`
   - The PR says this explicitly. Within a live sale, bidders behind one address share
     `rl:<ip>:/bids` at 120 per minute. That includes room bidders on venue Wi-Fi at a hybrid
     sale, and mobile users behind carrier-grade NAT.
   - **Failure scenario:** in a busy hybrid sale, about 40 room bidders on the venue network,
     with retries, can exceed 120 `POST /bids` per minute, and all of them get 429.
   - This is far smaller than the platform-wide bucket it replaces, but it is the same class of
     failure on the most important path.
   - **Fix (can follow):** when an `Authorization` header is present on bid and auto-bid writes,
     key on the hashed session, as `SESSION_READS` already does. Keep the per-address bucket for
     anonymous callers.

## Nits

1. `hasControlCharacter` is copied three times: `apps/web/src/lib/auth/safe-next-path.ts:4`,
   `packages/auth/src/safe-return-url.ts:4` and `packages/identity-rp/src/safe-return-path.ts:4`.
   With `isSafeMagicLinkNextPath` there are four `next` parsers with slightly different rules.
   - identity-rp still accepts encoded `//` and `\` (`/%2F%2Fx`, `/%5Cx`), while web and
     `packages/auth` reject them. That is not exploitable at the account sinks, because they
     redirect with the value still encoded.
   - Web already depends on `@auction/identity-rp`. Building `isSafeNextPath` on top of
     `safeRelativeReturnPath`, plus web's blocked prefixes, would remove one copy and the drift.
2. `isSafeHostedReturnPath` and `resolveHostedReturnUrl` are exported from `packages/auth`, but
   only tests import them. Either wire them into the hosted pages or delete them, so "auth is
   covered" does not rest on dead code.
3. The new API `rate-limit.test.ts` block is characterisation. It passes on main, because the API
   did not change. The real regression guard for P0-2 is the BFF route test, which does fail
   without the fix. That is fine, but the PR text calls the API tests "new behaviour".
4. The placeholder origin names differ (`next-path.invalid`, `placeholder.invalid`,
   `rp-return.invalid`). This is cosmetic.

## Checked and correct

- **The visitor cannot spoof the address through the BFF.**
  - `sanitizedProxyRequestHeaders` is an allowlist with no `x-lax-client-ip*` entries, and
    `withHeaders` then overwrites them.
  - The test "never passes on a client-ip header or token the browser sent itself" covers this.
- **The visitor cannot spoof the address at the API directly.**
  - The header needs a matching token (`timingSafeEqual`), a peer in the trusted CIDRs, and an
    address that parses (`client-ip.ts:63-69`).
  - The tests cover the cases with no token, a wrong token, an untrusted peer, and no token
    configured.
- **Limits still apply when the visitor address is missing.** `serverClientIpHeaders` returns
  `{}` for `unknown`, so the API keys on the web server's peer address (a shared bucket, not
  unlimited). The route-test mock now matches that real behaviour.
- **The visitor address comes only from proxy headers the platform sets.** It goes through
  `@auction/http-headers/client-ip`, which reads `DO-Connecting-IP`, `CF-Connecting-IP` only from
  a Cloudflare edge, and X-Forwarded-For from the right, never the leftmost entry. This is only
  safe while the edge guarantees in `docs/runbooks/client-ip-trust.md` hold: the ingress
  overwrites `DO-Connecting-IP`, and the origin accepts only Cloudflare traffic. The PR now relies
  on this for bids, where before it relied on it only for SSR and `/time`. That is acceptable and
  already documented.
- **Start-up checks fail closed.**
  - API `envSchema` rejects production without the token.
  - The web `register()` throw stops the server: in Next 15.5.21, `prepareImpl` awaits
    `ensureInstrumentationRegistered`, which rethrows.
  - It is skipped during `next build` (`NEXT_PHASE` guard), and CI e2e sets
    `APP_ENV=development`, so neither is affected.
  - `isProduction` matches the API's `APP_ENV` convention.
- **`isSafeNextPath` holds up against adversarial input.** I probed tab, LF, CRLF, NUL, DEL, their
  single- and double-encoded forms, `\`, `%5C`, `//`, `%2F%2F`, `%252F%252F`, a fragment `//`,
  a leading space, fullwidth solidus, NBSP, U+2028, ZWSP, NEL and overlong UTF-8. Every value it
  accepts resolves to the site's own origin.
  - `safeRelativeReturnPath` and `isSafeHostedReturnPath` reject every control-character variant.
  - All web `next` sinks go through `isSafeNextPath`: sso-probe, the lax-bid-web callback,
    post-login, auth-edge-policy, guards, account-link, identity onboarding and admin return.
  - `parseAdminListReturnTarget` now reuses it, and its prefix allowlist still applies afterwards.
- **Account's `safeReturnTo` is hardened.** It goes through identity-rp, and both the login route
  and the callback redirect use it.
- **Issuer continue URLs are safe.** They are origin- and path-allowlisted after parsing
  (`packages/auth/src/hosted-auth/browser/continue.ts:15-28`).
- **The tests fail without the fix.** I reverted the source files locally on a scratch copy and
  never pushed.
  - Web: 21 of the new tests fail (`isSafeNextPath` control characters, sso-probe, admin
    `returnTo`, and BFF bids and reads carrying the visitor address).
  - `packages/auth` `safe-return-url`: 13 fail.
  - identity-rp: 5 fail.
  - Account `safeReturnTo`: 3 fail, after rebuilding identity-rp's dist, because account resolves
    the built package.
  - API env: 1 fails.
- **No regressions for normal users.** Normal paths, query strings and the existing allowlists are
  unchanged, and the full web and API suites pass.
- **Real Postgres integration tests are not relevant.** The change touches no SQL, repository or
  migration code. No `*.integration.test.ts` touches rate limiting or the client-IP code.
- **Code fits the codebase.** The fix sits in the transport layer (BFF route) and leaves API
  policy alone, which is the right layer. Comments and naming match the surrounding idioms.

## Commands run

```text
pnpm install --frozen-lockfile --ignore-scripts
pnpm turbo run build --filter='@auction/api^...' --filter='@auction/web^...' --filter='@auction/account^...'   # 34/34
apps/web:  vitest run --maxWorkers=2 src/lib/auth src/lib/admin/admin-list-return-context.test.ts src/app/api/bff src/app/api/auth src/lib/http   # 48 files / 308 passed
apps/api:  vitest run --maxWorkers=2 src/middleware src/env.test.ts        # 27 files / 227 passed
packages/auth: vitest run --maxWorkers=2                                   # 67 files / 714 passed
packages/identity-rp: vitest run --maxWorkers=2                            # 10 files / 77 passed
packages/http-headers: vitest run --maxWorkers=2 (incl. client-address drift guard)   # 2 files / 29 passed
apps/account: vitest run --maxWorkers=2                                    # 125 files / 1113 passed
apps/web full: vitest run --maxWorkers=2                                   # 1615 files / 10787 passed, 10 skipped
apps/api full: vitest run --maxWorkers=2                                   # 738 files passed, 51 skipped (integration, no DB env) / 7773 passed
tsc --noEmit: api, web, auth, identity-rp, account                         # all 0
biome check <changed files>                                                # clean
node scripts/check-test-mocks.mjs | check-layers.mjs | check-web-guardrails.mjs | check-client-boundary.mjs | check-undeclared-imports.mjs | check-circular-deps.mjs   # all ok
Revert-to-prove (scratch copy, not pushed): git checkout origin/main -- <6 source files>; rebuilt identity-rp; reran new tests (failures listed above)
tsx probe of isSafeNextPath / safeRelativeReturnPath / isSafeHostedReturnPath / isSafeMagicLinkNextPath over adversarial inputs
```

Verdict: FIX FIRST

## Fixes after review

Branch `fix/bff-visitor-ip-and-next-redirect`, merged with `origin/main` first (merge commit `c114670fe`, no rebase). Each fix was checked by running its new test against the unfixed source, where it failed.

| # | Item | Fix commit | Evidence |
|---|------|-----------|----------|
| 1 | `isSafeMagicLinkNextPath` not hardened | `ee977a2cc` | New private guard `packages/auth/src/relative-path-guard.ts` (raw control characters, control characters plus `//` and `\` after each decode step, origin assertion), used by the magic-link parser. Test table in `magic-link-callback.test.ts`: 11 of the new cases fail on the old parser. |
| 2 | Web sent the token raw, API normalised it | `d302f6a0e` | One helper, `normalizeServerClientIpToken` in `@auction/http-headers/client-ip`, used by the API env, the web start-up assert and `serverClientIpHeaders` (so a padded token is sent normalised). Tests: `client-ip-token-config.test.ts` (a token that is 24 characters only with its quotes is refused; a padded, quoted valid token starts) fails without the fix; `client-ip.test.ts` covers sending and normalising. |
| 3 | prod compose never trusted web's address | `81c56b619` | Fixed subnet `172.28.0.0/24` for the compose network, `API_TRUSTED_PROXY_CIDRS` set to exactly that subnet, and nginx sets `DO-Connecting-IP $remote_addr` and clears `CF-Connecting-IP` on every `proxy_pass` location. I set it on all locations, not only the web one, because the API now trusts nginx's subnet and also reads `DO-Connecting-IP`. New `scripts/ci/verify-prod-client-ip-topology.test.mjs` (added to the CI script unit tests): 3 of 3 fail on the old files. Runbook `client-ip-trust.md` records the App Platform requirement. nginx must face visitors directly in this stack; behind another proxy all visitors would share that proxy's address. |
| 4 | Bearer requests still keyed per address | `b9d2ca071` | `POST /bids` and `PUT`/`DELETE /lots/:id/auto-bid` with an `Authorization` header are counted per hashed session. **Deviation from the proposal:** the address bucket is kept at ten times the budget instead of dropped. Keying only on the session would let one address send a made-up token with every request and never be counted, since a fresh token is a fresh bucket. 4 of the 6 new tests in `rate-limit.test.ts` fail on the old limiter (the others pin unchanged behaviour). |
| Nit 1 | `hasControlCharacter` copied, rules drifted | `74d70bed9` | identity-rp `safeRelativeReturnPath` now also rejects encoded `//` and `\` (4 new cases fail without it); web `isSafeNextPath` is built on it plus web's blocked prefixes, which removes one copy. `packages/auth` keeps its own small guard: it is the issuer-side package and a new dependency on identity-rp is a larger change than this review warrants. |
| Nit 2 | Unused hosted helpers | `1c7728afb` | Deleted `isSafeHostedReturnPath`, `resolveHostedReturnUrl`, their export and tests. No test can fail for a deletion; `tsc` and the full auth suite confirm nothing used them. |
| Nit 3 | PR text called characterisation tests "new behaviour" | PR body | Reworded under "Changes after review". |
| Nit 4 | Placeholder origin names differ | none | Left as is, cosmetic; the web copy is gone, two small guards remain. |

### Commands run (final head, `--maxWorkers=2`)

```text
tsc --noEmit: api, web, auth, identity-rp, http-headers, account          # all 0
pnpm exec biome check .; pnpm turbo run lint --affected                   # clean
static-checks steps of ci.yml except gitleaks and actionlint (unavailable) # all rc=0, incl. lint:e2e-tags, lint:e2e-portfolio, lint:test-mocks, lint:deps, layers, route DIP coverage, CI script unit tests with the new topology test
vitest: http-headers 37 | identity-rp 81 | packages/auth 709 | account 1113 | api 7782 passed, 51 integration files skipped (no database here; none touch these areas) | web 10799 passed, 10 skipped
```

Not run locally: gitleaks, actionlint, E2E and the database-backed integration tests.

## Final recheck (head 068dc74f1)

Branch `fix/bff-visitor-ip-and-next-redirect`. It was 5 commits behind `origin/main`, so I merged main
(merge commit `068dc74f1`, no rebase) and pushed it normally. The only conflict was the CI script unit
test list in `.github/workflows/ci.yml`. The resolution keeps main's new `home-lighthouse/*.test.mjs`
glob (and its domain build step) and this PR's `verify-prod-client-ip-topology.test.mjs`. Main's other
changes (auth two-step gate, backup codes, bid projection, home strip) touch none of this PR's files.
Nothing in the tree still references the deleted hosted helpers.

### Each finding, proven by reverting the fix locally (scratch worktree, never pushed)

| # | Reverted | Result with fix / without |
|---|----------|---------------------------|
| 1 | `packages/auth/src/magic-link-callback.ts` to `063e6c6d` | `magic-link-callback.test.ts`: 16/16 pass; without the fix 11 fail |
| 2a | `apps/web/src/lib/http/client-ip-token-config.ts` to `063e6c6d` | 10/10 pass; without the fix 1 fails (a token that is long enough only with its quotes is refused) |
| 2b | `serverClientIpHeaders` sending the token as stored | `client-ip.test.ts`: 35/35 pass; without the fix 1 fails ("sends the token the way the API reads it") |
| 3 | `nginx/nginx.conf` and `docker-compose.prod.yml` to `063e6c6d` | `verify-prod-client-ip-topology.test.mjs`: 3/3 pass; without the fix 3 fail |
| 4 | `apps/api/src/middleware/rate-limit.ts` to `063e6c6d` | `rate-limit.test.ts`: 19/19 pass; without the fix 4 fail |
| Nit 1 | `packages/identity-rp/src/safe-return-path.ts` to `063e6c6d` | `safe-return-path.test.ts`: 28/28 pass; without the fix 4 fail |

### Re-read of the fixes (security)

- **Finding 1.** The magic-link parser now uses `staysOnOwnOrigin`. That check rejects raw control
  characters, rejects control characters, `//` and `\` after every decode step, and asserts the origin.
  A fresh adversarial probe of `isSafeNextPath` and `isSafeMagicLinkNextPath` (raw, encoded and
  double-encoded control characters, CRLF, encoded slashes and backslashes, leading whitespace,
  U+2028, a fragment `//`, dot segments, overlong UTF-8, a malformed `%`) found no accepted value
  that leaves the origin. Both functions return the same answer on every probe. A fullwidth solidus is
  accepted, but it resolves on-origin, as the first review noted.
- **Finding 2.** One helper, `normalizeServerClientIpToken`, has the same semantics as the old API
  `trimEmptyToUndefined` (trim, strip one pair of matching quotes, trim again). Three places use it:
  the API env, the web start-up assert and the sending side. The sending-side normalisation sits in
  the shared `serverClientIpHeaders`, so every caller benefits.
- **Finding 3.** nginx sets `DO-Connecting-IP` from `$remote_addr` and blanks `CF-Connecting-IP` on all
  14 of its 14 `proxy_pass` locations. The trusted range for the API is exactly the compose subnet
  `172.28.0.0/24`. No service declares its own network. Client-sent `x-lax-client-ip*` headers still
  pass through nginx. They have no effect, because the API also requires the shared token,
  compared timing-safely. The runbook records the App Platform requirement (web's egress address must
  be inside `API_TRUSTED_PROXY_CIDRS`). That requirement is operational and outside this repo.
- **Finding 4.** `POST /bids` and `PUT`/`DELETE /lots/:id/auto-bid` with a bearer token are counted per
  hashed session, then per address at 10× the budget. A request denied by its session bucket does
  not count against the address. The address bucket still catches a flood of fresh made-up tokens. I
  confirmed that the `/bids/*` mount runs on the bare `/bids` POST, so `c.req.path` is `/bids` and the
  new branch is reached. Anonymous callers and bearer callers share the address counter but have
  different caps. That has no practical effect, because anonymous bid writes are rejected by
  `requireAuth` anyway.
- **Nit 1.** web `isSafeNextPath` is now identity-rp's `safeRelativeReturnPath`, plus an exact-match
  requirement (so trimmed input is rejected) and web's own blocked prefixes. The stricter identity-rp
  rule (no encoded `//` or `\`) applies only to the path part, so queries like `?x=a//b` still pass.
  The account, shop, shop-admin, shop-identity and art suites are green with it.

### Commands run (head `068dc74f1`, `--maxWorkers=2`)

```text
tsc --noEmit: api, web, account, auth (app), packages/auth, identity-rp, http-headers   # all 0
pnpm exec biome check .                                                                 # clean
pnpm turbo run lint --affected                                                          # 50/50
Every static-checks run step of ci.yml (incl. lint:e2e-tags, lint:e2e-portfolio, lint:test-mocks,
  lint:deps, layers, shop layers, route DIP coverage, identity lockfile, workflow permissions,
  orphan scripts, CI script unit tests incl. the topology test)                         # all rc=0
Local Postgres 16 + Redis, CI env vars, db:migrate + db:roles, then vitest with integration enabled:
  apps/api 790 files / 8109 passed, 0 skipped (integration ran)
  apps/web 1618 files / 10831 passed, 10 skipped
  packages/auth 66 / 719 | identity-rp 10 / 81 | http-headers 2 / 37
  apps/account 125 / 1113 | apps/shop 137 / 833 | apps/shop-admin 204 / 2136
  apps/shop-identity 23 / 194 | apps/art 117 / 882                                       # all pass
```

Not run locally: gitleaks and actionlint (binaries unavailable), and E2E.

### Remaining (none blocking)

- Operational, at App Platform cutover: web's egress address as seen by the API must be inside
  `API_TRUSTED_PROXY_CIDRS`, and `API_SSR_CLIENT_IP_TOKEN` must be set on both services. Otherwise
  P0-2 silently reverts to the shared bucket. The runbook covers this.
- Nit 4 (placeholder origin names) is still cosmetic and deliberately left as is.

Verdict: SHIP

## Merge with main

`origin/main` was merged into the PR branch (merge commit, no rebase). Three files conflicted. Reviewed behaviour was not changed.

1. `.github/workflows/ci.yml` (CI script unit tests line): the branch added `verify-prod-client-ip-topology.test.mjs`, and main added `verify-terraform-prod-var-parity.test.mjs`. Kept both.
2. `docker-compose.prod.yml` (web service `API_SSR_CLIENT_IP_TOKEN`): both sides required the variable and differed only in the comment and error text. Kept the branch version, whose message states the 24-character minimum and that the value must match the API's.
3. `apps/api/src/env.test.ts` (client-ip token tests): both sides added overlapping tests for the production requirement. Kept the branch's two tests (missing token, token under 24 characters). Kept the "not required outside production" test in main's form, which sets `NODE_ENV` and `APP_ENV` to development. The branch's original form only changed `APP_ENV`, and it failed after the merge because main's #1717 check keys on `NODE_ENV`.

Auto-merged without conflict, noted for the record: `apps/api/src/env.ts` now holds the branch's `APP_ENV` production check and main's `NODE_ENV` production check for the same token. A misconfigured production start-up can therefore report the issue twice. Both are kept, and this is harmless.

Verification after the merge:
- `tsc` (turbo typecheck, affected) passed.
- biome and all static-check guards passed, including `lint:e2e-tags` and `lint:e2e-portfolio`.
- The CI script node tests passed.
- Vitest suites passed for `http-headers`, `auth`, `identity-rp`, `apps/account`, the affected `apps/web` paths and all of `apps/api`. The single failing test was the env test above, now fixed.
- The API integration tests passed against a local Postgres, with `--maxWorkers=2`.

## CI fix

**Cause:** `static-checks` runs `@auction/web check:e2e-portfolio` without building packages. The guard loads `e2e/admin-visual-cases` -> `e2e/helpers/auth.ts`, which imported `isSafeNextPath` from `src/lib/auth/safe-next-path.ts`. That file now imports `@auction/identity-rp/safe-return-path`, which resolves to `dist/` and fails with `ERR_MODULE_NOT_FOUND` when nothing is built.

**Fix:** `e2e/helpers/auth.ts` now imports `safeRelativeReturnPath` from `packages/identity-rp/src/safe-return-path` by relative path, the way other e2e helpers import `packages/db` source. The guard script is unchanged. `lint:e2e-portfolio` passes with no `dist/` present, and the other static-checks lint steps and biome pass.
