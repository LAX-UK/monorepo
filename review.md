# Review: PR #1717, production start-up fails without client-IP proxy settings (auth P1-4, P1-5)

Reviewed head `e243b52c` (branch `fix/auth-trusted-proxy-config`, base `db5803f0`). It merges cleanly with current `main` (`4f6c03e4`). I reviewed it independently against:
- `origin/review-notes-audit-auth-account:audit.md` P1-4 and P1-5 (and P0-2, which P1-5 depends on);
- `origin/review-notes-audit-bid-journey:audit.md` and `origin/review-notes-audit-payments-staff:audit.md`. Neither has a client-IP finding; their P1-4/P1-5 are about suspension, KYC, disputes and refunds, so they are out of scope here.

## Summary

The PR does what the audit asked, in the right layer, which is each app's zod env schema. In `NODE_ENV=production`:
- auth refuses to start when `AUTH_TRUSTED_PROXY_CIDRS` is empty;
- auth refuses to start when `AUTH_TRUSTED_PROXY_HOPS` is set to anything other than an integer from 1 to 10;
- the API refuses to start without `API_SSR_CLIENT_IP_TOKEN`.

The error messages name the variable and say what goes wrong without it. Development, test, CI e2e, Lighthouse and the dev and test docker-compose files keep the old lenient behaviour:
- dev compose sets `NODE_ENV: development`;
- the CI start scripts leave `NODE_ENV` unset, so it defaults to `development`;
- the identity acceptance preflight uses `test`.

The tests fail without the fix: 6 in auth and 1 in the API.

One gap remained. The pre-apply Terraform contract guard (`scripts/ci/verify-auth-terraform-env.mjs`) lists the env keys auth needs in production, and it did not list the newly required `AUTH_TRUSTED_PROXY_CIDRS`. So a missing infra value would only show up as a failed deploy, not at `terraform plan`. The fix was a mechanical one-line addition to each list, so I pushed it to the PR branch as `107651ff`. It is a normal push, not a force push, and hooks ran.

The other points below are non-blocking follow-ups.

## Findings

1. **Fixed on the branch (`107651ff`).** `scripts/ci/verify-auth-terraform-env.mjs:30-62`: the Terraform auth env contract did not require `AUTH_TRUSTED_PROXY_CIDRS`.
   - **Failure:** the auction-infra test or prod spec has no `AUTH_TRUSTED_PROXY_CIDRS` on the auth component. `terraform-plan`, `terraform-apply-test` and `terraform-test-up` still pass, the next image deploy runs with `NODE_ENV=production` (set by `apps/auth/Dockerfile:56`), and auth fails health checks.
   - **Fix:** add the key to `testRequiredAuthKeys` and `prodRequiredAuthKeys`. Done. The guard's own check that `env.ts` declares the key passes. `node --test scripts/ci/verify-auth-terraform-env.test.mjs` skips here as before, because auction-infra is not checked out.
   - **Operator note:** if infra does not set this value yet, the Terraform workflows now go red until it does. That is intended, because the deploy would fail anyway.

2. **Follow-up, low.** Only the API side of the shared token is enforced. `apps/web/src/lib/http/visitor-ip.server.ts:14` reads `API_SSR_CLIENT_IP_TOKEN`, but web has no start-up env validation, so nothing checks this.
   - **Failure:** on App Platform, api has the token and web does not (or holds a different value). The API starts, web sends no `x-lax-client-ip-token`, and BFF and SSR calls are still keyed on the web server's address. This is the P0-2/P1-5 collapse the PR aims to prevent. `docker-compose.prod.yml` does require the token on both services (`:?`), so this affects only the App Platform deploy.
   - **Fix:** in a follow-up, add a production-only check for `API_SSR_CLIENT_IP_TOKEN` (24+ characters) in web's server start-up (`apps/web/instrumentation.ts` `register()` on the nodejs runtime), or extend the deploy spec check (`scripts/ci/assert-app-platform-spec.mjs`) to require the key on both api and web.

3. **Follow-up, low, already present on `main`.** `docker-compose.prod.yml:64-140` passes no `API_TRUSTED_PROXY_CIDRS` to the api service, so it uses the default `10.0.0.0/8` (`packages/http-headers/src/client-ip.ts:36`).
   - **Failure:** on the compose stack, nginx and web reach the API from the Docker bridge network, which is normally `172.16.0.0/12`. Forwarded addresses from nginx are therefore not believed, and direct browser→API traffic through nginx shares one bucket. The SSR token path is unaffected, because it is authenticated by the token, not the peer.
   - **Fix:** add `API_TRUSTED_PROXY_CIDRS: ${API_TRUSTED_PROXY_CIDRS:?…}` (or a compose-network default) next to the new `API_SSR_CLIENT_IP_TOKEN` line, and document it in `.env.production.example`.

## Nits

- `apps/api/src/env.ts:580-589` opens a new `if (e.NODE_ENV === "production")` block next to the POSTMARK one, although the main production block is at `:777`. Moving the check there would keep production checks in one place.
- `apps/auth/src/env.ts:112-117`, `:256` and `:457-462`: the hop count is carried as `NaN` through `.or(z.nan())`, then turned into an issue in `superRefine` and mapped back to `1` in a trailing `.transform`. This works and is tested, but it takes three steps. Keeping the raw value in preprocess and deciding "production: issue / elsewhere: 1" in one place would be easier to follow.
- The `.env.production.example` placeholder `CHANGE_ME_SHARED_API_WEB_CLIENT_IP_TOKEN` is 40 characters, so it passes the `min(24)` check if copied unchanged. The other `CHANGE_ME_*` secrets behave the same way, so this matches house style, but a production guard against `CHANGE_ME` values would be cheap.
- `AUTH_TRUSTED_PROXY_HOPS` is not in the #1702 cutover table (section 4.1). The other client-IP settings are, so P1-5's documentation part is covered there.

## Checked and correct

- **Audit P1-4:** an empty CIDR list and an invalid hop count both fail in production. Blank or unset hops still mean 1. `"0"`, `"11"`, `"abc"`, `"1.5"` and `"-1"` are rejected. Development falls back to 1, as before.
- **Invalid CIDR entries** (for example the copied `CHANGE_ME_PROXY_IP_OR_CIDR`) were already rejected at boot by `createTrustedProxyMatcher` (`apps/auth/src/infrastructure/client-ip.ts:18-32`), so "non-empty" is enough in the schema.
- **Audit P1-5:** the API requires the token in production. `API_TRUSTED_PROXY_CIDRS` and `API_TRUSTED_CLOUDFLARE_PROXY_CIDRS` fall back to non-empty defaults, so no new check is needed there. The cutover-doc part is in #1702 (`147e67a4`), which lists all three settings for api and web.
- **Message style** matches other production checks: `ctx.addIssue` with `path` and a message of the form "... in NODE_ENV=production: <consequence>". Only `loadEnv()` (`apps/api/src/index.ts:24`) and `loadAuthEnv()` (`apps/auth/src/index.ts:49`) parse these schemas, so no worker or migrate job inherits the new requirement.
- **Dev, test, CI and compose still start:**
  - `docker compose -f docker-compose.yml config -q` and `-f docker-compose.test.yml config -q` both pass.
  - The prod compose without an env file now names `AUTH_TRUSTED_PROXY_CIDRS` and `API_SSR_CLIENT_IP_TOKEN` as missing (`:?`).
  - The e2e, Lighthouse and admin stack scripts do not set `NODE_ENV=production`.
- **No secret values** in the examples or tests: only `CHANGE_ME_*` placeholders, a `127.0.0.1/32,::1/128` sample, `"s".repeat(32)` and the generator hint `openssl rand -hex 32`.
- **`turbo.json`:** the new keys follow the existing `AUTH_TRUSTED_*` entries in `globalEnv`.
- **No migration.**

## Commands run

All run on the PR head, in a separate worktree, with `pnpm install --frozen-lockfile` and the dependency builds done first.

```
pnpm exec biome check .                                                   # ok (3 pre-existing warnings)
pnpm turbo run typecheck --filter=@auction/api --filter=@auction/auth-app # 30/30 ok
# every static-checks guard from ci:verify, one at a time: lint:ui-guardrails, lint:client-boundary,
# lint:admin-capability-drift, lint:deps, lint:layers, lint:web-guardrails, lint:web-hop-links,
# lint:lib-admin-boundaries, lint:staff-legacy-shell, lint:bid-public-kit, lint:web-barrel-imports,
# lint:datetime, lint:staff-route-composition, lint:z-schema-transform, lint:e2e-portfolio,
# lint:e2e-tags, lint:test-mocks, lint:client-copy, lint:brand-name, lint:seller-commission,
# lint:compositor, lint:route-js-budget, ci:shop-architecture, ci:seo-migration, ci:docker-patches,
# ci:identity-boundary, ci:identity-extractability, ci:identity-exit-criteria,
# node scripts/lint-queue-registry.mjs                                    # 29/29 pass
(cd apps/auth && pnpm exec vitest run)                  # 137 files, 1695 passed, 188 skipped
(cd apps/api && pnpm exec vitest run --maxWorkers=2)    # 739 files, 7773 passed, 323 skipped
git apply -R <env.ts source diff>, then re-run src/env.test.ts:
  auth: 6 failed / 23 passed;  api: 1 failed / 40 passed   # tests fail without the fix; reverted, not pushed
docker compose -f docker-compose.yml config -q; docker compose -f docker-compose.test.yml config -q   # ok
docker compose --env-file /dev/null -f docker-compose.prod.yml config -q   # names the two new required vars
node --test scripts/ci/verify-auth-terraform-env.test.mjs                 # after 107651ff: skipped (no auction-infra), no failures
git merge-tree --write-tree origin/main HEAD                              # clean
```

No integration suite applies: the change is in env parsing only, with no SQL or transactions.

Verdict: SHIP
