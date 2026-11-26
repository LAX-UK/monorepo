Verdict: #74 SHIP (cf06b60), #1754 SHIP (179de1bfc)

# Review: auction-infra #74 and monorepo #1754 (production cutover settings)

Scope: auth, LAX Account and Bid only. Read against `docs/design/bid-production-cutover.md`
(PR #1702 branch, sections 4, 5, 7 P2/P2a, Q6, Q17, Q18), main at `4fd7baa2`, release at
`71d3ee70` (the SHA the live prod images carry), the live spec names (26 Nov) and DOCR tags.
Nothing was planned or applied against production.

- **#1754: SHIP after one line.** The 18 `TF_VAR_*` lines (the body says 19) are the same in plan and
  apply, and none of them has a fallback except `ACCOUNT_ENABLED`. Merged alone it changes nothing,
  because Terraform ignores `TF_VAR_*` for variables a layer does not declare. Add
  `TF_VAR_org_module_hidden: ${{ vars.ORG_MODULE_HIDDEN || 'true' }}` (finding 3).
- **#74: FIX FIRST.** The env names match main's code, and no secret has a value or a default.
  The diff replaces nothing (see "Destroy / recreate"). Four things need fixing before merge, set
  out below.

## Findings

### P1

1. **"Can be applied before the window" has not been shown.** This will be the first apply of the
   `auction-infra` prod layer over a spec that release's in-repo Terraform wrote. Both use the
   same state key, `ephemeral-prod/terraform.tfstate`. The first apply therefore brings in every
   pre-existing difference between auction-infra `main` and the live spec, not only #74's:
   - auth gains `TURNSTILE_SECRET_KEY` (`main.tf:350`). Release's auth reads it
     (`origin/release:apps/auth/src/index.ts:233`, `runSignInTurnstileGate`). That turns the
     Turnstile gate on for release's sign-in.
   - auth gains `AUTH_TRUSTED_PROXY_CIDRS`.
   - api gains an empty `XERO_TOKEN_DEK_KEY`.
   - The app region changes from `lon1` to `lon`.
   - `SENTRY_RELEASE` is dropped.
   - Health checks move to `/health/ready`. Release serves this route on api, auth and ws, which
     I checked in release code.
   - Web drops to `WEB_INSTANCE_COUNT`.

   Every spec change also redeploys every component. Gate: before the window, run plan only. Apply
   before the window only after someone has read the plan diff line by line against the live spec.
   Keep `WEB_INSTANCE_COUNT=2` until W7.
2. **Merging #74 blocks every prod plan and apply until all settings exist.** `infra_ref` defaults
   to `main`, and the new variables have no default, so they fail validation. That also blocks the
   W1 maintenance-page toggle and any urgent release-side change. Order: owner creates the
   settings, then #1754 merges, then #74.
3. **`org_module_hidden` defaults to `true`, against D3** (`variables.tf:221`). Neither workflow
   passes it, so the only way to change it is to edit the code. Flipping the default now would
   change release before the window: release's api reads `FORCE_ORG_MODULE`. On main, the hidden
   setting is also half-applied. `NEXT_PUBLIC_FORCE_ORG_MODULE` reaches web's server code at run
   time, but main's Dockerfile has no build argument for it, so client bundles treat the module as
   visible. Fix: pass `ORG_MODULE_HIDDEN` through the workflows (#1754), keep it `true` until the
   window, and set it to `false` at W7 once the org E2E passes (D3).
4. **Two fail-fast secrets that the plan does not catch.**
   - `check_in_token_secret` (`variables.tf:442`): main's api requires at least 48 characters in
     production (`apps/api/src/env.ts:781-787`); release requires 16. Prod sets the GitHub secret
     `CHECK_IN_TOKEN_SECRET`, whose length is unknown.
   - `xero_token_dek_key` (`variables.tf:476`): empty passes the plan, but main's api will not start
     while `XERO_CLIENT_ID` is set (`env.ts:610-617`).

   Add validations (`== "" || length >= 48`, and required when `xero_client_id != ""`) so the plan
   names the missing setting instead of the deploy failing at W7.

### P2

5. **`web_revalidate_url` is a required owner variable, but no environment has proven a value.**
   The code treats it as optional: when it is missing, purges are a no-op
   (`packages/background-runtime/src/web-public-cache-invalidator.ts:100-109`). Its only callers
   are api and worker. Derive it in Terraform instead (`http://web:3000/api/revalidate`, the
   internal route, which reaches the single instance) and set the same on test first. Or make it
   optional with an empty default.
6. **Readiness as the only health check** (`main.tf:241,325,361`). It checks DB and Redis, plus
   JWKS on auth. The module sets no timeout or failure threshold, so a DB failover or a slow probe
   under load fails every api, auth and ws instance together. Set
   `timeout_seconds`/`failure_threshold` explicitly, or keep `/health/live` as the liveness check
   and use `/health/ready` for readiness.
7. **Parity with test, the configuration the E2E proves.**
   - Test lists the account host in `WEB_ORIGINS` and prod does not. Main's code does not need it:
     Account's browser code makes no cross-origin calls, and step-up uses a same-origin
     `postMessage`.
   - Test web sets `SILENT_SSO_ENABLED=true` and prod leaves it unset.

   For each, pick one value and use it on both environments.
8. **No `tftest` with `account_enabled = true`.** Add a plan-mode test that renders `account`:
   repository `lax-prod-account`, domain, ingress and `/health/ready`.

### P3

- Web keeps `/api/health`, which is correct: release has no `/api/health/ready`. Move web to
  `/api/health/ready` after the cutover.
- The #1754 body says 19 variables; it adds 18.

## Destroy / recreate (from the diff)

- Components are keyed by name and account is appended. Nothing is renamed or removed.
- Postgres, Redis, `random_password`, ATG white label and existing DNS are untouched. Persistent
  adds one `account` record.
- Expect one in-place `digitalocean_app` update, one record create, and the uptime check only
  when account is enabled.
- The plan must show 0 to destroy. Confirm `region` is an in-place change; that change predates
  #74.

## Scope conflicts

**(a) OIDC registration (W8).** `configure-oidc-clients.ts:66-69` refuses `OIDC_CLIENT_IDS` only
when `NODE_ENV=production`. Running without `NODE_ENV` gets around the guard, but that defeats
the guard's purpose. Don't do it. Machine clients come from env only and are not registered.
Options:

- **A (config only):** generate the three Shop and lax.art secrets and register the full
  registry. Their clients are enabled, but their hosts do not exist.
- **B (small code change):** `OIDC_DISABLED_CLIENT_IDS` registers named clients as
  `disabled: true` with no secret. The full-registry run stays authoritative. **Recommended.**

**(b) Account deletion.** Yes, self-service deletion fails for everyone, in both LAX Account and
Bid. `askProducts` asks `bid` and `shop`. With no Shop URL, Shop answers `unavailable`, so
`requestDeletion` returns `not_eligible` (`apps/auth/src/services/account-deletion.service.ts:96-103,157-171`).
`checkPurgeEligibility` also never clears, so deletions already requested never purge.

- **Smallest correct fix:** an explicit auth setting for which products to ask, for example
  `DELETION_ELIGIBILITY_PRODUCTS=bid` in production, defaulting to all.
- Don't infer it from a missing URL, because a missing URL after Shop launches must still block.
- A stub endpoint would be the wrong fix.

**(c) Art listing 503.** Nothing user-facing calls it. It is only the Bid admin "Return to
lax.art" action (`return-lot-to-lax-art.service.ts`), and only for register-linked lots, of which
production has none.

**(d) Shop and lax.art origins on auth.** Harmless. They are used only for links on hosted pages
in Shop or lax.art flows (`packages/auth/src/hosted-auth/view.ts:53-80`), not for CORS or trusted
origins (`WEB_ORIGINS`).

## Resolved from code

- **Web instance count = 1 is justified.** Each instance has its own Next.js Data Cache: there is
  no `cacheHandler` in `apps/web/next.config.ts`, and `revalidateTag` drops tags only on the
  instance that handled the request (`docs/runbooks/public-page-cache.md:61`). The cost is a single
  point of failure. Bid fields are never cached.
- **`WEB_REVALIDATE_URL` is optional.** Its callers are api and worker.
- **`WEB_ORIGINS`** drives CORS and verify-origin on api (`apps/api/src/app.ts:111-164`), and
  Better Auth `trustedOrigins` plus `/api/auth` CORS on auth.

## Owner items

- Q17: the proxy ranges.
- The length of `CHECK_IN_TOKEN_SECRET`.
- Create `XERO_TOKEN_DEK_KEY`; answer Q9.
- Account size and instance count.
- D3 flip timing.
- Silent SSO and `WEB_ORIGINS` parity with test.
- Choose (a) A or B, and approve the code fix for (b).
- How many deletion requests are pending in production.
- Read the first prod plan: the Turnstile gate on release's auth, and the region change.

## Recheck after fixes (auction-infra #74 at d7e7bc5, #1754 at 2a08af746)

I checked each change in the diff itself, not in the PR body.

**First-round P1s: all closed.**

1. **Apply before the window.** The body now says plan only before the window, apply at W7, and
   gives the merge order. It lists every pre-existing drift item, including the Turnstile gate on
   release's auth.
2. **Prod plans blocked by missing settings.** The merge order is in the body. `web_instance_count`
   now defaults to 2, the workflows fall back to `'2'`, and account size and count are fixed.
   - Correction to the body: the persistent layer does not declare these variables, so the W1
     maintenance toggle is not blocked.
3. **Organisation module.** `org_module_hidden` keeps its default `true`. Both workflows now pass
   `ORG_MODULE_HIDDEN || 'true'`, and W7 sets it to `false`.
4. **Fail-fast secrets.**
   - `check_in_token_secret`: the new rule allows empty or at least 48 characters. Empty is safe.
     `effective_check_in_token_secret` then uses the state-generated `random_password`, which is 48
     characters, so main's api starts.
   - `xero_token_dek_key`: the existing 64-hex rule now has a new companion rule: required while
     `xero_client_id` is set. Cross-variable validation needs Terraform 1.9, and the pinned version
     is 1.9.8.

**Other changes**

- **Cache purge.** The `WEB_REVALIDATE_*` pair is now optional and must be set together. With
  neither set, none of it reaches api, worker or web.
- **Health checks.**
  - api and ws are back on `/health/live`, as live today.
  - auth and account are on `/health/ready`, with test's delay and period.
- **Parity with test.**
  - `account.lax.bid` is now in `cors_allowed_origins`.
  - `SILENT_SSO_ENABLED=true` is set on web. Release does not read it.
- **Account component.** It runs 1 x professional-xs, per the owner's answer.
- **New tftest.** `account-component.tftest.hcl` runs in CI with every provider mocked. It uses a
  new non-secret `spec_*` module output, which carries no env values. It checks both states:
  - Enabled: the account service, its domain and its ingress.
  - Default: no account service and no `account.lax.bid` domain.
- **Destroy / recreate.** Still nothing destroyed or recreated.

**New: the first ephemeral apply happens at W2, not W7.** The runbook turns ATG off at W2, and
that is an ephemeral apply while release is still running. So the drift lands at W2, with release
images pinned and behind the maintenance page:
- the Turnstile gate on release's auth;
- every component redeploys.

That is acceptable. Release is stopped at W3. Write it into the runbook: W2 uses the release SHA
and `WEB_INSTANCE_COUNT` is unset.

**Turnstile on rollback.** Turnstile needs no decision before the window. It does matter if there
is a rollback: release would then run with the captcha gate on. Before P6, confirm that release's
sign-in still works with the gate on, or remove `TURNSTILE_SECRET_KEY` from auth in the rollback
apply.

**Still separate.** The deletion-products setting and the disabled Shop/lax.art OIDC clients are
separate monorepo PRs and must merge before W7/W8. Q17 proxy ranges and the cache purge URL are
still open.

## Second recheck (auction-infra #74 at cf06b60, #1754 at 179de1bfc)

**Names.** Every new key matches main's code.
- auth reads `STAFF_EMAIL_CHANGE_MACHINE_*`, `DATA_REQUESTS_MACHINE_*`,
  `SUBJECT_EXPORT_MACHINE_*` and `SUBJECT_EXPORT_{BUCKET,REGION,ENDPOINT,READ_*}`
  (`apps/auth/src/env.ts:131-175`).
- api reads `IDENTITY_{STAFF_EMAIL_CHANGE,DATA_REQUESTS,SUBJECT_EXPORT}_CLIENT_*`
  (`apps/api/src/env.ts:82-115`).
- `apps/auth/src/index.ts:317-372` mounts each route only when its pair is set.

**Auth starts with these values.**
- Each pair is complete.
- Every secret is at least 32 characters, which Terraform validates.
- The four ids (`auth-service`, `subject-export-worker`, `bid-data-requests`,
  `staff-email-change`) are all different, which `env.ts:351-405` requires.
- The bucket quartet is complete.

api and worker need nothing else. The worker's export settings are deliberately unset.

**Bucket.** Matches `docs/runbooks/subject-data-export.md` §Infrastructure:
- `lax-subject-exports` in lon1, private.
- Prefix `subject-exports/` expires after 8 days; incomplete multipart uploads are aborted after
  1 day.
- auth's key is read-only and limited to this bucket.
- There is no `force_destroy`, which is right for production.
- The tftest asserts all three: private ACL, 8-day expiry, read-only key.

**No destroy.** Only new resources are added (bucket, key, env entries). No existing bucket or key
is touched.

**`TF_SPACES_*` stays with Terraform.** It is used only in the provider block (`providers.tf:39`)
and is never put into a component's env. The state backend keeps its own `SPACES_*` keys.

**Sentry for account.**
- Runtime DSN: from the `SENTRY_DSN_ACCOUNT` fallback until sentry/prod has an account project.
- Client DSN: baked in at build (`build-images.yml:193`).
- Sample rates: account gets traces 0.05 and profiles 0. Prod web (`sentry/_shared`) runs 0.05 and
  0.05. The traces rate matches. Profiling off is test's choice. That is a cost choice for the
  owner, not a defect. Account reads both rates through `@auction/observability`.

**New, P2: "Download my data" waits until the worker PR ships.** With the auth and api halves on
and the worker unset, a request is accepted and then waits with no consumer; the runbook says
"requests wait". The 72-hour failure rule never fires, because no job ever runs. Land the worker PR
before W7, or tell support that requests wait until it does.

**P3: SENTRY_AUTH_TOKEN at runtime.** Once the token is set, account receives
`SENTRY_AUTH_TOKEN` at run time through `sentry_build_env`. auth strips it, but account (like web
and api) does not. Consider stripping it the way auth does.
