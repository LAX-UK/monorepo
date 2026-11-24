# Review: PR #1704 — prod OIDC issuer fail-fast (G4) and terraform plan/apply var parity (G5)

Reviewed head `c283c9c8` (`fix/g4-g5-ws-oidc-tfplan-main`) against `docs/design/bid-production-cutover.md` on the PR #1702 branch (`docs/bid-production-cutover`, sections 4.1 ws row, 4.x terraform note, R4, track A).

## Summary

G4 is done properly. In `NODE_ENV=production`, `apps/ws` now refuses to start when `OIDC_ISSUER_URL` is missing or contains `localhost`/`127.0.0.1`. This is the same substring rule `apps/auth` and `apps/api` use. Dev and test still get the localhost default. I proved this by booting the built `dist/index.js` under each case. The compose files and example envs no longer mention `OIDC_ISSUER`/`JWKS_URL`.

G5's workflow change is also correct. The plan workflow now passes exactly the same 128 `TF_VAR_*` names as apply, with identical values. The new drift check does fail when a var is added or changed in the job/step `env:` blocks; I proved this locally.

It has two blind spots, both reproduced:

1. It does not see vars that are exported at run time through `$GITHUB_ENV`. Today two prod TF vars are passed this way.
2. Its blanket `*_image_tag` exemption lets image-tag vars disappear from plan without failing. The PR body justifies the exemption by calling these "apply-only inputs", but plan passes them too.

The doc's acceptance condition is that the check "fails on drift", and today it can miss drift in both of these ways. The fixes are small, but they change what the check does (a new detection path and a narrower exemption), not just mechanics, so I have not pushed them to the PR branch.

## Findings

1. **The drift check ignores TF vars exported through `$GITHUB_ENV`.**
   - Where: `scripts/ci/verify-terraform-prod-var-parity.mjs:11`. The only regex is `^\s*(TF_VAR_[a-z0-9_]+):\s*(.*)$`, which matches YAML `env:` keys only.
   - Failure scenario: both workflows already set `TF_VAR_app_git_branch` and `TF_VAR_app_image_tag` with `echo "TF_VAR_…=…" >> "$GITHUB_ENV"`:
     - `.github/workflows/terraform-plan-prod.yml:217,224`
     - `.github/workflows/terraform-apply-prod.yml:219,240`

     If someone adds `echo "TF_VAR_foo=on" >> "$GITHUB_ENV"` to apply only, the check prints `parity OK` and exits 0. The plan would then no longer show what apply does, which is exactly what G5 is meant to prevent. I reproduced this with a probe that injects such a line after `terraform-apply-prod.yml:219`: the result was `{"missingInPlan":[],"missingInApply":[],"valueDrift":[]}`.
   - Fix: also collect names from run-time exports, compared by name only, because their values are computed in shell. I verified that the following makes the same probe report `missingInPlan: ["TF_VAR_review_probe_env"]`, while the real workflows still pass and the existing 3 tests still pass:
     ```js
     // after the env: loop in tfVars()
     for (const m of text.matchAll(/(TF_VAR_[a-z0-9_]+)=.*>>\s*"?\$GITHUB_ENV/g)) {
       if (!out.has(m[1])) out.set(m[1], "<runtime>");
     }
     ```
     Also add a unit test: a run-time export in apply only must show up in `missingInPlan`.

2. **The `*_image_tag` exemption is wider than needed and hides a missing image-tag var.**
   - Where: `scripts/ci/verify-terraform-prod-var-parity.mjs:7,18-21`, and the test at `scripts/ci/verify-terraform-prod-var-parity.test.mjs:18`.
   - Failure scenario: plan passes all six per-component tags with the same value as apply (`${{ inputs.app_image_tag }}`, `terraform-plan-prod.yml:110-115` vs `terraform-apply-prod.yml:112-117`), so they are not apply-only. I deleted `TF_VAR_art_image_tag` from the plan workflow and the check still exited 0. A plan made that way would show the art component falling back to a different tag than apply would pin.
   - Fix: delete `EXEMPT` (the two workflows already agree on names and values), or apply it only to `valueDrift`. Then update the "ignores image tags" test to expect a name mismatch on `_image_tag` vars to be reported.

## Nits

- `apps/ws/src/env.ts:26`: the substring rule misses `0.0.0.0`, `[::1]` and `*.localhost`. It matches `apps/auth/src/env.ts:289` and `apps/api/src/env.ts:778`, so I'm leaving it for a shared helper later rather than diverging here.
- `apps/ws/src/env.test.ts`: the production cases only check `success === false`. Asserting `error.issues[0].path` equals `["OIDC_ISSUER_URL"]` would stop an unrelated validation failure from making these tests pass.
- `scripts/ci/verify-terraform-prod-var-parity.mjs:11`: the `[a-z0-9_]` regex skips any upper-case `TF_VAR_` name. There are none today, but `[A-Za-z0-9_]` costs nothing.
- The `ZOHO_ARTWORK_WEBHOOK_SECRET` that plan now reads ends up in `prod-ephemeral-plan.txt`, which is uploaded as an artifact (`terraform-plan-prod.yml:290-295`), unless `auction-infra` marks the variable/env `sensitive`. This is the same exposure as the existing Stripe/Zoho secrets plan already passes, so it is not new. I could not verify it from this repo, so it is worth confirming in `auction-infra`.
- `docs/design/bid-production-cutover.md` (PR #1702) still says the ws issuer "Defaults to `http://localhost:3003` with no production check". Update it once this merges.

## Checked and correct

- **The ws rule matches api/auth.** auth checks `OIDC_ISSUER_URL` together with the other origins for `localhost`/`127.0.0.1` under `NODE_ENV=production` (`apps/auth/src/env.ts:281-294`). api does the same through `originChecks` (`apps/api/src/env.ts:767-784`). ws now applies the same test plus an explicit "required" check. The default moved into a `.transform`, so `WsEnv.OIDC_ISSUER_URL` is still a `string`, and the consumers (`apps/ws/src/index.ts:123-150`) are unchanged. `tsc --noEmit` is clean.
- **Boot proof of the built `dist/index.js`:**

  | `NODE_ENV` | `OIDC_ISSUER_URL` | Result |
  | --- | --- | --- |
  | production | unset | `Invalid WS environment`, exit 1 |
  | production | `http://localhost:3003` | `Invalid WS environment`, exit 1 |
  | production | `http://127.0.0.1:3003` | `Invalid WS environment`, exit 1 |
  | production | `https://auth.lax.bid` | `WebSocket gateway listening` |
  | development | unset | `WebSocket gateway listening` |
  | test | unset | `WebSocket gateway listening` |
  | test | localhost | `WebSocket gateway listening` |
- **Dev, test and E2E are not broken.** The ws `Dockerfile` sets `NODE_ENV=production`, but no compose/CI path runs that image with a localhost issuer:
  - `docker-compose.yml` ws is `NODE_ENV: development`.
  - `docker-compose.test.yml` has no ws service.
  - `e2e-pr.yml` and `e2e-stabilization.yml` start ws with `pnpm … start` and no `NODE_ENV`, so it defaults to development.
  - In those same jobs api/auth already run with a localhost issuer, so the rule would have failed them first anyway.
- **Compose files:**
  - `docker compose -f docker-compose.yml config`: ws gets `OIDC_ISSUER_URL=http://localhost:3003` and `OIDC_INTERNAL_BASE_URL=http://auth:3003`, with no `OIDC_ISSUER`/`JWKS_URL`. The issuer matches auth/api/worker in the same file, so `iss` still validates. JWKS goes through the internal URL, which is reachable inside the network.
  - `docker-compose.prod.yml`: with the var unset, interpolation now fails with `services.ws.environment.OIDC_ISSUER_URL: required variable OIDC_ISSUER_URL is missing a value`, the same as api/web.
- **Example envs and old names:** `.env.example` and `.env.production.example` no longer reference `OIDC_ISSUER`/`JWKS_URL`. `rg '\bOIDC_ISSUER\b|\bJWKS_URL\b'` over apps, docs and compose finds nothing left for ws; the only remaining `JWKS_URL` uses are the unrelated `jwks-rotate`/`jwks-restore-active` workflows.
- **Plan/apply var parity:**
  - The sorted unique `TF_VAR_*` names are identical in both workflows (128 each), and the parity script reports zero value drift. The five added vars match apply byte for byte, including the defaults (`'off'`, `''`).
  - Apply's `Require Shop Stripe secrets` guard is a check, not a TF var, so it is correctly not mirrored.
  - The plan job is `environment: prod`, so it can read the `ZOHO_ARTWORK_WEBHOOK_SECRET` environment secret.
- **The drift check fails on env-block drift.** I added `TF_VAR_review_probe_new_var` to apply's job `env:` and got `missingInPlan: TF_VAR_review_probe_new_var`, exit 1. I changed apply's `ALERTS_SEND_MODE` default to `'live'` and got `valueDrift: TF_VAR_alerts_send_mode`, exit 1. Both edits were reverted.
- **The check runs on every PR.** It is wired into `ci.yml` `static-checks`, which runs on `pull_request` and `merge_group` with no path filter, and its test is in the CI script unit-test list.
- **No secrets in the diff.** The only secret-like addition is a `${{ secrets.… }}` reference. PR checks (41, including `static-checks` and `ci-result`) are green.

## Commands run

```
git fetch origin fix/g4-g5-ws-oidc-tfplan-main docs/bid-production-cutover main
git diff origin/main...origin/fix/g4-g5-ws-oidc-tfplan-main
git show origin/docs/bid-production-cutover:docs/design/bid-production-cutover.md | grep -n G4/G5/OIDC_ISSUER
sed -n 275,300p apps/auth/src/env.ts; sed -n 760,800p apps/api/src/env.ts
grep -oE 'TF_VAR_[A-Za-z0-9_]+' terraform-{plan,apply}-prod.yml | sort -u ; diff  -> identical, 128 each
grep -nE 'TF_VAR_' … | grep -v 'key: value'   -> found the $GITHUB_ENV exports
node scripts/ci/verify-terraform-prod-var-parity.mjs                  -> OK, exit 0
node --test scripts/ci/verify-terraform-prod-var-parity.test.mjs      -> 3/3 pass
# drift proofs (all reverted)
add TF_VAR_review_probe_new_var to apply env:          -> exit 1, missingInPlan
change ALERTS_SEND_MODE default in apply               -> exit 1, valueDrift
delete TF_VAR_art_image_tag from plan                  -> exit 0  (finding 2)
probe: echo "TF_VAR_review_probe_env=on" >> $GITHUB_ENV in apply only -> no drift reported (finding 1)
same probe with the proposed tfVars() patch            -> missingInPlan: TF_VAR_review_probe_env; real workflows still OK; tests 3/3
pnpm install --frozen-lockfile --filter @auction/ws... --ignore-scripts
npx turbo run build --filter=@auction/ws...
(apps/ws) npx tsc --noEmit                         -> clean
(apps/ws) npx vitest run --maxWorkers=2            -> 5 files, 24/24 pass
(apps/ws) NODE_ENV=… OIDC_ISSUER_URL=… node dist/index.js   -> boot table above
docker compose -f docker-compose.yml config --format json  (ws env)
env -i docker compose -f docker-compose.prod.yml --env-file /dev/null config  -> ws OIDC_ISSUER_URL required
grep -rnE '\bOIDC_ISSUER\b|\bJWKS_URL\b' docs apps/ws README.md .github compose files
grep of added lines for secret-like values
GitHub: PR #1704 check runs (all success/skipped)
```

Verdict: FIX FIRST

## Fixes after review

Fix commit: `a708b7516` on `fix/g4-g5-ws-oidc-tfplan-main` (merged `origin/main` into the branch first, no rebase).

1. **Finding 1, `$GITHUB_ENV` exports.** `tfVars()` now also collects `TF_VAR_*=… >> $GITHUB_ENV` names, compared by name only (value recorded as `<runtime>`), as the review proposed. Tests: a run-time export present only in apply is reported in `missingInPlan`, and a run-time export in both with different shell values is not drift. Evidence: the new tests fail on the old script, pass now (7/7); real workflows report parity OK.
2. **Finding 2, image-tag exemption.** Removed `EXEMPT` entirely, since the workflows already agree on names and values. The old "ignores image tags" test is replaced by "does not exempt image-tag vars" (a missing `_image_tag` var shows in `missingInPlan`) and a plain value-drift test.
3. **Nit, ws test assertions.** The production cases in `apps/ws/src/env.test.ts` now assert `error.issues[0].path` equals `["OIDC_ISSUER_URL"]`.
4. **Nit, regex case.** The name pattern is now `[A-Za-z0-9_]`; test added for an upper-case name.
5. **Nit, localhost substring rule (`0.0.0.0`, `[::1]`, `*.localhost`).** Not changed, as the review suggested: it matches auth and api, and a shared helper is better done separately.
6. **Nit, `ZOHO_ARTWORK_WEBHOOK_SECRET` in plan output.** Not verifiable from this repo; needs a check in `auction-infra` that the variable is marked sensitive. No change here.
7. **Nit, design doc wording.** The doc lives on the #1702 branch, so it is not changed here; update after this merges.

PR body updated to describe the new check behaviour and test counts. No screenshots were requested.

Checks run: `biome check` on `scripts/ci` and `apps/ws` (clean after format), `apps/ws` `tsc --noEmit` clean, `vitest run --maxWorkers=2` 24/24, parity test 7/7, lint guards `lint:e2e-tags`, `lint:test-mocks`, `lint:deps`, `lint:layers`, `lint:datetime`, `lint:brand-name`, `lint:client-copy`, `lint:z-schema-transform` pass. Across `scripts/ci/*.test.mjs`, 2 tests fail (`staff-totp-at-rest-bootstrap`, worker projector SSOT); they fail identically without my change.

## Final recheck (head a708b751)

Independent recheck of `a708b7516` on `fix/g4-g5-ws-oidc-tfplan-main`. The PR diff against current `origin/main` (`9cd61ee3`) is the same 10 files as before; the branch merges cleanly with main (`git merge-tree`), and #1707, which landed after the merge commit, touches none of them.

**Finding 1 (`$GITHUB_ENV` exports): fixed.**
- `tfVars()` now also collects `TF_VAR_*=… >> $GITHUB_ENV` names, compared by name only.
- Revert proof: with the pre-fix script (`c283c9c8`) put back, `detects a run-time $GITHUB_ENV export missing from plan` fails. With the fix it passes.
- Live probe: an extra `TF_VAR_probe_env` export injected after `terraform-apply-prod.yml:219` gives `missingInPlan: TF_VAR_probe_env`, exit 1. The probe was reverted.
- The only `TF_VAR_*` lines in either workflow that are not env keys are the two known exports and apply's shell reads at 196-204. The reads have no `>> $GITHUB_ENV`, so nothing is wrongly counted.

**Finding 2 (image-tag exemption): fixed.**
- `EXEMPT` is gone.
- Revert proof: `does not exempt image-tag vars` fails on the old script and passes now.
- Live probe: deleting `TF_VAR_art_image_tag` from plan gives `missingInPlan: TF_VAR_art_image_tag`, exit 1. The probe was reverted.

**Nits.**
- ws path assertions: putting back `origin/main`'s `apps/ws/src/env.ts` makes all 3 production cases in `env.test.ts` fail. They pass on the head.
- Upper-case regex: `matches upper-case TF_VAR names` fails on the old script and passes now.
- The other nits (shared localhost helper, plan-output sensitivity in `auction-infra`, design doc wording on #1702) were left on purpose, as recorded above. None of them blocks this PR.

**Regressions and CI-equivalent checks on the head.**
- `node scripts/ci/verify-terraform-prod-var-parity.mjs` reports parity OK, exit 0. The parity test passes 7/7, and 3 of those 7 fail without the fix.
- The full `CI script unit tests` list from `ci.yml` passes 104/104 once `identity-contracts` is built, as CI does. The 2 failures noted in the fixes section were caused by that missing build, not by this PR.
- `apps/ws`: `tsc --noEmit` is clean and `vitest run --maxWorkers=2` passes 5 files, 24/24.
- `pnpm exec biome check .`: no errors (3 warnings, none in changed files).
- These guards all exit 0: `lint:e2e-tags`, `lint:test-mocks`, `lint:deps`, `lint:datetime`, `lint:z-schema-transform`, `lint:client-copy`, `lint:brand-name`, `lint:legal-names`, `lint:e2e-portfolio`, `check-layers.mjs` and `verify-reusable-workflow-permissions.mjs`.
- GitHub: 41 check runs on the head are success or skipped, including `static-checks` and `ci-result`.
- There is no UI change, so no screenshots are needed.

**Remaining (non-blocking, follow-ups):**
- Confirm in `auction-infra` that `ZOHO_ARTWORK_WEBHOOK_SECRET` is marked sensitive.
- Update the ws issuer wording in the #1702 design doc after this merges.
- Consider a shared prod-origin helper covering `0.0.0.0`, `[::1]` and `*.localhost` for ws, api and auth.

Verdict: SHIP

## Merge with main

Merged `origin/main` into `fix/g4-g5-ws-oidc-tfplan-main` (merge commit, no rebase). One conflict, no reviewed behaviour changed.

### Conflict: `.github/workflows/ci.yml` (static-checks job)

- Branch side added a "Terraform prod plan/apply var parity" step and added `verify-terraform-prod-var-parity.test.mjs` to the "CI script unit tests" list.
- Main side added a "Build domain for the home Lighthouse state-plan tests" step and appended `scripts/ci/home-lighthouse/*.test.mjs` to the same list.
- Resolution: kept both. Order is identity-contracts build, parity step, domain build, then a single "CI script unit tests" step. Its list is main's list plus the parity test. Nothing else was dropped or reordered.

### Verification after merge

- `tsc` (turbo typecheck, 88 tasks): pass.
- `biome check`: pass, with 3 warnings only.
- All `lint:*` guards in the static-checks job, including `lint:e2e-tags` and `lint:e2e-portfolio`: pass.
- `ci:shop-architecture`, `ci:seo-migration`, `ci:docker-patches`, `ci:identity-exit-criteria` and `ci:orphan-scripts-report`: pass.
- Terraform prod var parity check: pass.
- CI script unit tests, including home-lighthouse: 313 pass, 1 fail. The failure is `worker-projector-names.test.mjs`. It fails the same way on a clean `origin/main` checkout and the branch does not touch it, so it is pre-existing.
- `apps/ws` vitest (`--maxWorkers=2`): 30 pass.
- `apps/api` `src/integration` suites (`--maxWorkers=2`): 7 pass. The Postgres-backed integration suites were not run because no database is available in this environment.
