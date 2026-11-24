# Review: PR #1698, Bid home Lighthouse CI speed budget (H14)

Reviewed head `2f246cc0` (base `d79fd5a8`) against `docs/design/bid-home-ux.md` (from `origin/docs/bid-home-ux-spec`), sections 5 (H14) and 8 (PR 3).

## Summary

The scope is right. The PR adds only the H14 gate: a pinned `@lhci/cli`, a budget table, a state plan, a runner, a CI job and one `data-home-state` attribute. The budget numbers match the spec exactly (LCP 2000ms, CLS 0.05, TBT 200ms, median of 3 runs, mobile and desktop), and `REPORT_ONLY` is empty.

The gate does not work yet. The PR's own CI run (job 138505594219, run 45410794227) failed in two ways:

1. **It never reached a second state.** The seed already puts the page in `live`, so `live` matched at once and was measured. After the script moved 8 sales into `justEnded`, the page still did not show that state after 180s. The script threw and stopped, so justEnded, upcoming, recentResults and betweenSeasons were never measured. The state-switching mechanism, which is the core of the PR, has not worked once.
2. **live/mobile is over budget:** LCP 5371ms (budget 2000) and TBT 733ms (budget 200). live/desktop passed. As merged, this would turn `ci-result` red on every `apps/web` PR.

The PR body says waiting out the cache is "the only way to avoid a second server or a cache-purge hook". That is wrong: `apps/web/src/app/api/revalidate/route.ts` is an existing, secret-gated purge route.

## Findings

1. **The state switch fails; justEnded was never reached in CI.**
   - Where: `scripts/ci/home-lighthouse/run.mjs:60-69` (`waitForState`) and `:105-108`.
   - Failure: the CI log shows `Moved 8 sale(s) into the justEnded state; waiting for the page.`, then 184s later `Error: The home page did not reach the justEnded state within 180s`.
   - Cause: not confirmed. The artifact with the web log could not be downloaded from this sandbox, because the proxy blocks the blob host. The likely cause is that the ISR route (`revalidate = 60`) and the 60s fetch-cache entries (`CATALOGUE_FETCH_POLICIES.home` and `.sales`, tags `catalogue-home` and `catalogue-sales`) each serve stale-while-revalidate. Waiting on that is slow and not deterministic.
   - Fix: purge the cache instead of waiting.
     - Set `WEB_REVALIDATE_SECRET` in the job env. A CI-only value is fine; it is not a secret.
     - After each `moveSalesTo`, POST `{"tags":["catalogue-home","catalogue-sales","catalogue-lots"]}` to `/api/revalidate` with the `x-revalidate-secret` header. Then poll for the state as now.
     - Add no new app code.
     - Read `web.log` in the run artifact to confirm the cause. Include proof that all 5 states were reached (the log lines) in the PR.

2. **One state failing to load hides every later state, contrary to the script's own contract.**
   - Where: `scripts/ci/home-lighthouse/run.mjs:105-108`. The docstring at `:6-7` says "Every state is measured before the run fails, so one miss never hides another."
   - Failure: this happened in CI. One `waitForState` timeout made Node exit with an uncaught error. Four states and eight profile runs never ran, and the "Over the speed budget" summary was never printed. A `moveSalesTo` error does the same.
   - Fix: wrap each state's `moveSalesTo` and `waitForState` in try/catch. On error, push `${state}: <reason>` to `failures` and `continue`. Then exit 1 once, with a summary that tells "did not reach state" apart from "over budget".

3. **live/mobile misses the budget, and nothing records it.**
   - Where: `scripts/ci/home-lighthouse/budget.mjs:22` (`REPORT_ONLY = {}`), and the job wiring at `.github/workflows/ci.yml:1484` (in `ci-result`).
   - Measured in CI on this head, median of 3 runs: LCP 5371ms and TBT 733ms on live/mobile. live/desktop passed.
   - Failure: merged as it is, `home-lighthouse` fails on every PR that touches `apps/web`, `packages/ui`, `packages/marketing-ui` or `packages/branding`, or the lockfile, and `ci-result` blocks the merge.
   - Fix: do not loosen the limits. Once Finding 1 is fixed and all 10 state/profile pairs have run, add each pair that misses to `REPORT_ONLY` with its measured numbers and the reason. For example: `"live:mobile": "LCP 5371ms / TBT 733ms on run 45410794227; cover image from images.unsplash.com plus hydration cost; tracked in <issue>"`. Then update the PR body's "Evidence" section, which says no numbers exist.

4. **The LCP element comes from the public internet, so the measurement is not deterministic.**
   - Where: `packages/db/src/seed/dev/legacy-demo-seed.ts:304-309`, measured through `scripts/ci/home-lighthouse/run.mjs:71-87`.
   - What happens: the seeded sale covers are `https://images.unsplash.com/...` URLs (allowed in `apps/web/next.config` `remotePatterns`). The cover slide, which is the LCP candidate, goes through `/_next/image`, which fetches it from Unsplash during the measured load.
   - Failure: LCP depends on Unsplash and runner egress latency. The same commit can pass one run and fail the next, and an Unsplash outage fails the gate.
   - Fix: point the seeded cover and lot images at local fixtures before measuring. Either rewrite `cover_images` (and the lot image keys) in `moveSalesTo` to files under `apps/web/public`, or add a hermetic image set to the seed.

5. **The paths filter misses inputs that change what is measured.**
   - Where: `.github/workflows/ci.yml:1338-1347`.
   - Failure: a PR that changes `HOME_STATE_WINDOWS` or `HOME_SECTION_ORDER` (`packages/domain/src/home-state.ts`) skips the gate, although it changes the page and the state plan's windows. So do the API's sale list (`apps/api/**`), the visibility filters (`packages/validators/**`), the seed (`packages/db/**`), `packages/types/**` and `scripts/ci/start-e2e-web.mjs`.
   - Fix: add `packages/domain/**`, `packages/validators/**`, `packages/types/**`, `packages/db/src/seed/**`, `apps/api/src/routes/sales/**`, `apps/api/src/services/sale/**` and `scripts/ci/start-e2e-web.mjs`. Or follow the e2e-pr filter, which covers the whole stack the page reads.

6. **The state-plan tests check a copy of the resolver, not the real one.**
   - Where: `scripts/ci/home-lighthouse/state-plan.test.mjs:12-24`.
   - Failure: `resolve()` re-implements `resolveHomeState` with hard-coded 72h, 60d and 90d windows. If someone changes `HOME_STATE_WINDOWS` (for example `justEndedHours` to 48) or the state priority, these tests still pass while the plan stops producing the state it names.
   - Fix: import `resolveHomeState` from `@auction/domain`. `build-packages` already builds `packages/domain/dist`, and the job needs it. Assert on the real result. I ran exactly this check locally (see "Commands run"), and all five states resolve correctly for 3 or more sales.

7. **The script needs a superuser and disables FK triggers for a reason that does not exist.**
   - Where: `scripts/ci/home-lighthouse/run.mjs:33-34`, plus the header comment at `:9` ("owner role").
   - What happens: the comment says "The sale's own status triggers guard real transitions". I found no trigger `ON sale` in `packages/db/drizzle/*.sql`; the status guards are in the application. `set local session_replication_role = replica` also needs superuser and turns off every FK and audit trigger for the transaction.
   - Failure: `pnpm ci:perf:home` run with an owner role that is not superuser fails with `permission denied to set parameter "session_replication_role"`. It only works in CI because `postgres` is superuser.
   - Fix: remove the line and the comment. The check constraint `sale_end_after_start` is already met by the plan.

## Nits

- `run.mjs:36`: the sale query does not filter `deleted_at is null`. A soft-deleted sale can take a lead slot, such as the one `active` sale. The API hides it, and the page then resolves to the wrong state. Add `and deleted_at is null`.
- `state-plan.mjs:30`: `upcoming` needs at least 3 sales, because the first 2 slots are ended. `planHomeState("upcoming", ["a","b"])` resolves to betweenSeasons, and the single-sale test leaves `upcoming` out without saying why. Either put the scheduled sale first (`lead: [scheduled(0), ended(120d)]`), or check the sale count and throw a clear error.
- `ci.yml:1449`: `npx --yes wait-on` is unpinned. This matches `e2e-pr.yml:280`, but the gate is meant to be pinned. Use `wait-on@<exact>` or a devDependency.
- `ci.yml:1329` and `:1465-1484`: `home-lighthouse-paths` is not in `ci-result` needs. If the filter job fails, `home-lighthouse` is skipped and `ci-result` passes. This is the same pre-existing pattern as `shop-v1-paths`, so it is not new to this PR.
- `waitForState` matches the attribute string in the whole HTML stream. It works, but a wrapper that renders `null` when no section has content (`home-sections-view.tsx:75`) never gets the attribute, and that state times out with no clear reason. Say so in the comment, or put the attribute on the page frame.
- The runtime is fine: the build takes about 10 minutes, and each state and profile takes about 1 minute (3 runs at about 20s). A full run would take about 10 minutes plus the state switches, well inside `timeout-minutes: 40`, as long as Finding 1 removes the up-to-180s waits.

## Checked and correct

- **Scope.** Only H14 (PR 3). There are no visual changes. The one app change is a `data-home-state` attribute on the sections wrapper.
- **No production behaviour change.** The attribute adds no query parameter, header or branch, and reveals nothing secret: the state is already readable from the page content.
- **Budget.** `budget.mjs:11-15` is exactly LCP 2000, CLS 0.05 and TBT 200, at `error` level with `aggregationMethod: "median-run"`. `REPORT_ONLY` is empty and its test requires a reason.
- **Profiles.** Mobile uses the Lighthouse default (simulated, Moto G-class); desktop uses `preset: "desktop"`. Both run 3 times.
- **Pinning.** `@lhci/cli` is pinned to exactly `0.14.0`, and the lockfile specifier is updated to match. `dorny/paths-filter` is pinned by SHA, as elsewhere. Postgres 16 and Redis 7 match `e2e-pr.yml`.
- **Wiring.** `home-lighthouse` is in `ci-result` needs. With `if: always()`, a skipped job passes and a failure or cancellation fails. The unit tests are added to the "CI script unit tests" step.
- **No secrets.** All env values are the same throwaway CI constants as the other browser gates. Reports and logs go up with `if: ${{ !cancelled() }}` and 7-day retention.
- **Determinism of state data.** The plan is pure, `now` is passed in, and sales are taken in a stable order (`order by id`). Against the real `resolveHomeState` (built `packages/domain/dist`), every state resolves to itself for 3, 12 and 24 sales.
- **The component test fails without the change.** With `home-sections-view.tsx` reverted to main, "names the home state on the wrapper" fails, and it passes on the PR head.
- **Body claims verified:** 16 node tests pass, Biome is clean, and `tsc` for apps/web shows only the `@auction/api/app` error that is already there.
- The existing `lighthouserc.json` and `ci:perf` are unchanged.

## Commands run

```
git fetch origin main docs/bid-home-ux-spec pull/1698/head:pr1698 && git checkout pr1698
git diff origin/main...pr1698
pnpm install --frozen-lockfile
node --test scripts/ci/home-lighthouse/*.test.mjs              # 16 pass, 0 fail
pnpm exec biome check scripts/ci/home-lighthouse apps/web/src/components/sections/home/sections .github package.json   # clean
pnpm turbo run build --filter='./packages/*' --concurrency=2   # 37/37
(cd apps/web && pnpm exec vitest run src/components/sections/home/sections/home-sections-view.test.tsx --maxWorkers=2)   # 2 pass
# with home-sections-view.tsx reverted to origin/main: 1 failed (the data-home-state test), 1 passed
(cd apps/web && pnpm exec tsc --noEmit -p .)                   # only TS2307 @auction/api/app (pre-existing)
node check-plan.mjs   # planHomeState checked against the real resolveHomeState from packages/domain/dist, for 1, 2, 3, 12 and 24 sales
# CI evidence: GitHub Actions job 138505594219 (run 45410794227) log, read through the GitHub API
```

Verdict: FIX FIRST

## Fixes after review

Fix commits on `perf/bid-home-lighthouse-ci`: `8c96e5ff` (main fix), `7ede1164` (purge route), `3573d365` (report-only numbers). Evidence: the gate was run end to end locally (Postgres 16, Redis 7, production build, `run.mjs`) twice; both runs reached all 5 states and measured all 10 state/profile pairs, and the second exited 0. The numbers are in the PR body. Unit tests: 43 node tests pass; each fix has a test that fails without it.

1. **State switch.** Fixed in `8c96e5ff` and `7ede1164`. The gate now purges with `POST /api/revalidate` (CI-only `WEB_REVALIDATE_SECRET`) and then polls. One difference from the review: the route refused `catalogue-home` with HTTP 400, and the home page's reads carry only that tag, so the review's tag list could not work as written. I allowed `catalogue-home` in `parseRevalidateTags` (a one-line app change, still behind the secret), with `revalidate-request.test.ts`, which fails without it. Evidence: log lines "The home page shows the <state> state." for all five states.
2. **One state hid the rest.** Fixed in `8c96e5ff` (`measure-states.mjs`, `measure-states.test.mjs`). The summary separates "did not reach state" from "over the speed budget".
3. **Mobile over budget.** Fixed in `3573d365`. All five mobile pairs miss (LCP 5344 to 5538ms, TBT 565 to 869ms); they are `REPORT_ONLY` with those numbers. Desktop passes in every state (LCP 1149 to 1326ms, TBT 4 to 11ms). The PR body now has the table.
4. **LCP image.** Fixed in `8c96e5ff`. Seeded sale covers and lot images are rewritten to five fixtures in `apps/web/public/demo/home-lighthouse`. Test: `move-sales.test.mjs`. Mobile LCP stayed about 5.4s with local images, so the miss is not network.
5. **Paths filter.** Fixed in `8c96e5ff` (`workflow.test.mjs`).
6. **Resolver copy.** Fixed in `8c96e5ff`. The tests use the real `resolveHomeState` for 1, 2, 3, 12 and 24 sales, and the unit-test step builds `@auction/domain` first.
7. **Superuser.** Fixed in `8c96e5ff`. `session_replication_role` is gone; `move-sales.test.mjs` fails if it comes back.

Nits: `deleted_at is null` added; the `upcoming` plan leads with the scheduled sale so it works with one sale; `wait-on@8.0.5` pinned; `home-lighthouse-paths` added to `ci-result` needs; the empty-wrapper caveat is documented in `wait-for-state.mjs`. No UI changed, so no screenshots were retaken.
