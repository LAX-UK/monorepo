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

## Final recheck (head 3573d365)

Rechecked head `3573d365` (PR base `87515672`, which is the current `origin/main`; the branch merges cleanly and is not behind) against the spec on main (`docs/design/bid-home-ux.md`, H14) and the findings above.

Verdict: FIX FIRST

### Blocking

1. **CI is red on this head, in two places.** Run 45428121201:
   - `web vitest (5/8)`: `src/app/api/revalidate/route.test.ts` > "refuses tags outside the public sale and lot set" expects `catalogue-home` to get HTTP 400, and it now gets 204. This is the existing test for the route that `7ede1164` widened. The fix commit added `revalidate-request.test.ts` but did not update this test or run it. I reproduced the failure locally.
   - `home-lighthouse` (the new job) failed: `justEnded: did not reach state (the home page did not show the justEnded state within 60s)`. The other four states were reached and measured. So Finding 1 is still open in CI.

2. **The planned states do not hold: the API rewrites them while they are being measured. This is the cause of the CI miss, and it also invalidates the local numbers.**
   - Where: `scripts/ci/home-lighthouse/move-sales.mjs` moves `sale.status` and dates only. The API started by the job runs the in-process lifecycle sweep every 10s (`apps/api/src/index.ts:99-111`: `lotLifecycleService.runTransitions()` then `saleLifecycleService.reconcileSaleStatuses()`, when `CRON_INTERNAL_SECRET` is unset, as in this job). The sweep derives sale status from the lots, which keep their seeded state and times.
   - Evidence, isolated: I moved to `justEnded` and purged, then polled `/` every 2s. It showed `justEnded` at 0s and `live` from 63s. In the DB, 7s after the move, three of the plan's `scheduled` sales (start dates 3 to 8 days ahead) had become `active` and one had become `ended` (`updated_at` 16:21:52, move at 16:21:45). The page flips once the 60s cache window for the reads runs out.
   - Evidence, in the full run: my probe polled `/` every 5s while `run.mjs` ran. Lighthouse runs at 16:15:09 and 16:15:29 (filed under `justEnded-desktop`) and 16:16:59 (filed under `upcoming-desktop`) loaded a page in the `live` state. So `waitForState` passing before the measurement does not prove the measurement saw that state.
   - Fix: make the stack stop rewriting the plan. Either move the lots with their sales (status and times consistent with each planned sale status), or keep the API's in-process sweep off in this job (for example a `LIFECYCLE_EXECUTION_OWNER` other than `api`, or a CI-only `CRON_INTERNAL_SECRET` with no worker). Then re-read `data-home-state` after each `lhci autorun` and record "state changed during measurement" as a failure, so drift cannot pass silently. Add a test for both.

3. **Finding 4 is not fixed: the measured pages have no working images, and the first state still loads Unsplash.**
   - The fixture paths are written into `sale.cover_images` and `lot.images` as `/demo/home-lighthouse/fixture-*.jpg`. The API treats them as storage keys and returns `http://localhost:3001/static/uploads/demo/home-lighthouse/fixture-*.jpg`, which is a 404 (the files are in `apps/web/public`, which the API does not serve). Every `/_next/image?url=http://localhost:3001/static/uploads/demo/...` on the page returns HTTP 400. This covers the cover slide (`fixture-b`, `w=1920`) and every hang and lot tile. `http://localhost:3000/demo/home-lighthouse/fixture-a.jpg` itself returns 200, so the files are fine and only the URL the page uses is wrong.
   - So justEnded, upcoming, recentResults and betweenSeasons were measured with broken images. That understates image cost, and the "desktop passes" result is not evidence about the real page.
   - `live` was measured with the old Unsplash lot images. The purge drops `catalogue-*`, but the lot reads behind the hang section were not refreshed: the page carried no fixture references until 16:13:05, after all three live/mobile runs (16:12:04 to 16:12:39). Those three LHRs show 6 `images.unsplash.com` requests through `/_next/image` and 0 fixture requests. The PR body's "No request leaves the runner" is not true for this state.
   - The `largest-contentful-paint-element` audit errors in this Lighthouse 12.1 / Chromium combination (`TraceElements ... frame_sequence`), so the reports do not name the LCP element. With Playwright, the LCP on live (mobile and desktop) is the `<h1>` sale title, not an image. That holds only while the images are broken or late, so it does not show that the image path is hermetic.
   - Fix: give the fixtures a URL the stack actually serves. Either copy them into the API's local storage root (`STORAGE_LOCAL_ROOT`, default `uploads`) under the key that is written, or write absolute URLs on a host that `next.config` `remotePatterns` allows and that serves the files. Purge or wait out the per-item lot and sale reads before the first state too. Then assert in `run.mjs` that the cover image on the page returns 200 before measuring.
   - Test gap: `move-sales.test.mjs` "sale covers and lot pictures become local fixtures" still passes when the `cover_images` rewrite is removed, because the lot images alone satisfy it. Assert the sale update and the lot update separately.

### Fixes that are real (reverse-applied locally, never pushed)

Each fix's source hunk was reverted on its own, the relevant tests were run, and the hunk was restored.

| Finding | Reverted hunk | Result |
|---|---|---|
| 1 purge | `catalogue-home` removed from `HOME_CACHE_TAGS` | `cache.test` fails (1) |
| 1 route | `CATALOGUE_HOME_TAG` removed from `BROAD_TAGS` | `revalidate-request.test.ts` fails (1) |
| 2 | try/catch removed from `measureStates` | 3 tests fail |
| 3 | LCP limit raised to 6000 / a desktop pair made report-only | 2 fail / 1 fails |
| 4 | `cover_images` rewrite removed | **0 fail** (gap above); with the lot update also removed, 1 fails |
| 5 | `packages/domain/**` removed from the filter | `workflow.test` fails |
| 6 | `justEnded` lead set to 100h (outside the real 72h window) | 3 fail against the real `resolveHomeState` |
| 7 | `set local session_replication_role = replica` put back | `move-sales.test` fails |
| nits | `deleted_at` filter / `wait-on` pin / `ci-result` needs | 1 test fails each |

- No superuser or FK-trigger tricks remain: no `session_replication_role` or trigger changes anywhere in the diff. The updates are plain, in one transaction.
- The paths filter covers what the review asked: `packages/db/**` is a superset of `packages/db/src/seed/**`, and `apps/api/**` covers the sale routes and services. `packages/domain`, `validators` and `types` and `scripts/ci/start-e2e-web.mjs` are also in it.

### Local end-to-end run

Postgres 16, Redis 7, the job's env, migrate, seed, `db:roles`, `db:configure-oidc-clients`, production build of api, auth-app and web, the stack started as in the job, then `node scripts/ci/home-lighthouse/run.mjs` with Chromium 1243. It printed "shows the <state> state" for all five states and exited 0. Medians of 3 (4-core sandbox):

| State | Mobile LCP / TBT / CLS | Desktop LCP / TBT / CLS |
|---|---|---|
| live | 5346 / 894 / 0.017 | 1153 / 46 / 0 |
| justEnded | 5754 / 716 / 0.017 | 1398 / 83 / 0 |
| upcoming | 5476 / 739 / 0 | 1340 / 33 / 0 |
| recentResults | 5398 / 576 / 0.017 | 1306 / 28 / 0 |
| betweenSeasons | 5566 / 866 / 0 | 1228 / 30 / 0 |

These match the PR body within noise: mobile LCP 5.3 to 5.8s, and desktop under budget. My desktop TBT is higher on this box, but still under 200ms. CI on this head gives the same mobile picture (upcoming 5273 / 880, recentResults 5260 / 621, betweenSeasons 5277 / 875). Mobile being report-only is reasonable on these numbers, and the reasons record them. But because of Blocking 2 and 3, these numbers do not yet measure "each state with local images". The exit code was 0 while two desktop runs measured the wrong state.

### Other checks

- Repo guards run by static-checks all pass locally on the head: `biome check .`, queue-registry lint, `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `web-guardrails`, `web-hop-links`, `lib-admin-boundaries`, `staff-legacy-shell`, `bid-public-kit`, `web-barrel-imports`, `staff-route-composition`, `staff-list-template`, `datetime`, `e2e-portfolio`, `e2e-tags`, `z-schema-transform`, `test-mocks`, `client-copy`, `brand-name`, `seller-commission`, `compositor`, `route-js-budget`, `legal-names`, `lint:deps`, `check-layers`, `check-shop-api-layers` and the workflow permission check. The `static-checks` job is green in CI.
- `node --test scripts/ci/home-lighthouse/*.test.mjs`: 43 pass. `home-sections-view.test.tsx` and `revalidate-request.test.ts` pass.
- Merge with `origin/main`: clean (`git merge-tree`), 0 commits behind, so no merge was needed.
- Scope and spec: still H14 only. The app changes are the `data-home-state` attribute and `catalogue-home` in the purge route's allowlist. The route stays secret-gated, and the change is reasonable once `route.test.ts` is updated to refuse a tag that is still outside the set (for example `catalogue-press`). I left that one-line test change to the author, because CI stays red on Blocking 2 either way.

### Commands run

```
git fetch origin main review-notes-pr1698-review pull/1698/head:pr1698 && git checkout pr1698
git merge-tree --write-tree origin/main pr1698                     # clean
pnpm install --frozen-lockfile && pnpm turbo run build --filter='./packages/*' --concurrency=2
pnpm --filter @auction/db db:migrate && db:seed:local && db:roles && db:configure-oidc-clients
pnpm turbo run build --concurrency=2 --filter=@auction/api --filter=@auction/auth-app --filter=@auction/web
# start api :3001, auth :3003, web via scripts/ci/start-e2e-web.mjs :3000; wait-on@8.0.5
CHROME_PATH=/opt/pw-browsers/chromium node scripts/ci/home-lighthouse/run.mjs   # all 5 reached, EXIT=0
# probe: curl / every 5s during the run, recording data-home-state and image hosts
# LHR parse: network-requests (unsplash vs fixture), LCP/TBT/CLS per run
# Playwright PerformanceObserver: LCP element per profile; img currentSrc per section
# isolated: moveSalesTo('justEnded') + purge, poll / every 2s for 150s -> justEnded 0s, live 63s; psql shows statuses rewritten at +7s
node --test scripts/ci/home-lighthouse/*.test.mjs                   # 43 pass; each reverse-apply as in the table
(cd apps/web && pnpm exec vitest run src/lib/cache/revalidate-request.test.ts src/app/api/revalidate/route.test.ts src/components/sections/home/sections/home-sections-view.test.tsx --maxWorkers=1)   # route.test fails
# all static-checks lint guards (listed above)
# CI: run 45428121201, jobs home-lighthouse 138567108762 and web vitest (5/8) 138567109541, logs read via the GitHub API
```

## Fixes after recheck

Fix commits on `perf/bid-home-lighthouse-ci` (merged with `origin/main` first; it was already up to date at `87515672`): `36047dfe` (route test), `4c00e9af` (states held, local pictures), `e288717a` (report-only numbers). Evidence: CI run 45443673227, job `home-lighthouse` 138623730540, passed with all 10 pairs measured; one full local end-to-end run exited 0; 66 home-lighthouse unit tests pass.

1. **CI red: `route.test.ts`.** Fixed in `36047dfe`. The refusal case now posts `catalogue-press`, which is still outside the purge set. `route.test.ts`, `revalidate-request.test.ts` and `home-sections-view.test.tsx`: 8 pass.

2. **States drifted, and `justEnded` was not reached.** Fixed in `4c00e9af`. There were two causes, and both are fixed:
   - **Lifecycle sweep.** The job env sets `LIFECYCLE_EXECUTION_OWNER: worker`, an existing switch, and the job starts no worker. The API then logs `lot-lifecycle worker skipped` and starts neither the BullMQ lot consumer nor the 10s in-process sweep (`apps/api/src/index.ts:62,100`). No app code or production config changed. `workflow.test.mjs` asserts the env value and that no worker and no `CRON_INTERNAL_SECRET` are in the job.
   - **API list cache (new finding).** The API keeps `/sales` and `/lots` lists in Redis for 20s (`catalogue:<route>:<query>`, `cached-catalogue-list.service.ts`). A direct DB move never clears that cache, so the web purge re-read the old list and cached it for another 60s. Locally, with the sweep already off, the API still returned `active,scheduled,...` straight after the DB was moved to all-`ended`. My first local run then showed the page changing only every ~61s and skipping `justEnded` and `recentResults`. `api-cache.mjs` now SCANs and DELs `catalogue:*` after each move (`ioredis` added to the root devDependencies; the lockfile change is importer-only). Its test checks the pattern against the API source.
   - **Drift is a failure.** `watchState` polls `data-home-state` every 2s for the whole `lhci autorun`. Any other reading adds `state changed during measurement (saw X at T)`, and that fails the pair even when it is report-only. Tests are in `wait-for-state.test.mjs` and `measure-states.test.mjs`.
   - **Evidence.** In isolation, `justEnded` held for 90s of polling every 2s, and the sale statuses were identical before and after. Before the fix they were rewritten at about +7s. In the local full run, `run.mjs` took 23 to 29 readings per pair, every one of them the planned state. A separate probe polled `/` every 5s from 17:00:29 to 17:09:53 and saw 5 unbroken blocks (live 20, justEnded 24, upcoming 19, recentResults 23, betweenSeasons 26), with no flip back. In CI, all 10 pairs had 22 to 30 readings, all in the planned state.

3. **Broken images, and Unsplash on `live`.** Fixed in `4c00e9af`.
   - **Why the review's first option does not work.** The API's storage root serves `http://localhost:3001/static/uploads/...`, and `/_next/image` refuses that host because it is not in `remotePatterns`. Allowing it would be a production config change.
   - **What the job does instead.** It writes absolute URLs on a host that `remotePatterns` already allows, `https://test.lax.bid:8443/demo/home-lighthouse/fixture-*.jpg` (the pattern names no port). It maps `test.lax.bid` to 127.0.0.1 in `/etc/hosts` and serves only the five files over HTTPS from `fixture-server.mjs`. The cert is a throwaway self-signed one, made by `openssl` in the job and trusted only by the web app and `run.mjs` through `NODE_EXTRA_CA_CERTS`. If the hosts entry is missing, the fetch fails rather than reaching the internet, and `run.mjs` also checks that the name resolves to 127.0.0.1.
   - **Pictures are set before the stack starts.** `use-fixture-images.mjs` runs once, after the seed. So no cached read ever held a seed picture, and the `live` state's stale-Unsplash problem cannot happen. `move-sales.mjs` now moves status and dates only.
   - **New finding: covers need `media_asset`.** The API returns a legacy cover only when its key has a `media_asset` row (`presentLegacySlot`). The seed has none, so the cover and the "Coming up" cards had no picture, and `upcoming` rendered no image at all. The step now upserts the five fixtures with their real size (checked against the JPEG frame header in a test) and a blur preview.
   - **Checks.** Before measuring, every `/_next/image` URL in the page HTML (decoded from both `&amp;` and the RSC payload's `&`) must answer 200 with an image type. After measuring, `imageProblems` fails the pair on any picture from another host, any non-200 picture, or no picture at all.
   - **Evidence.** Across the 30 local reports, all 2559 requests went to `localhost:3000`. Every picture was `/_next/image` from `test.lax.bid:8443`, HTTP 200, and there were 0 Unsplash requests. The fixture server logged 78 requests, all 200. In CI, each pair loaded 9 to 13 pictures, all from `test.lax.bid:8443` and all 200.
   - **LCP element.** The Lighthouse audit still errors, so I used a Playwright PerformanceObserver. The LCP is a fixture `<img>` in 8 of 10 pairs. In live/desktop and upcoming/desktop it is the `<h1>`, because on a wide screen the headline is larger than the cover picture. That is how the page lays out, not a missing image.
   - **Test gap closed.** `use-fixture-images.test.mjs` asserts the `sale.cover_images` update and the `lot.images` update in separate tests.

**Numbers (CI, medians of 3).** Desktop passes in every state: LCP 1275 to 1362ms, TBT 0, CLS 0. Mobile misses in every state: LCP 6461 to 6636ms, TBT 270 to 337ms, CLS 0.017. The mobile pairs stay report-only, and `budget.mjs` now records these numbers (`e288717a`). With working pictures, mobile LCP is about 1.2s slower than the 5.3s measured with broken ones. Locally (4 cores), mobile LCP was 5792 to 6473ms with TBT 755 to 940ms, and desktop LCP 1169 to 1251ms with TBT 12 to 41ms. The full tables are in the PR body.

**Other checks.** Every static-checks guard passes locally (biome, queue registry, every `lint:*` in the job, deps, layers, shop architecture, seo migration, docker patches, identity exit criteria, workflow permissions, orphan scripts, identity lockfile, route DIP coverage). The full "CI script unit tests" step gives 163 pass and 2 pre-existing skips. CI run 45448454986 on `e288717a` (the record-only budget commit, now the PR head): **success**, every job green, `home-lighthouse` and `static-checks` included.

### Commands run (fixes)

```
git merge origin/main                                    # already up to date
pnpm install --frozen-lockfile && pnpm turbo run build --filter='./packages/*'
dropdb/createdb auction_ci; db:migrate, db:seed:local, db:roles, db:configure-oidc-clients
node scripts/ci/home-lighthouse/use-fixture-images.mjs   # 8 sales, 35 lots, 5 media_asset rows
openssl req -x509 ... -subj /CN=test.lax.bid; echo "127.0.0.1 test.lax.bid" >> /etc/hosts
node scripts/ci/home-lighthouse/fixture-server.mjs key.pem cert.pem &
pnpm turbo run build --filter=@auction/api --filter=@auction/auth-app --filter=@auction/web
LIFECYCLE_EXECUTION_OWNER=worker: api :3001, auth :3003, web (NODE_EXTRA_CA_CERTS) :3000
CHROME_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome NODE_EXTRA_CA_CERTS=... node scripts/ci/home-lighthouse/run.mjs   # EXIT 0
# probe: GET / every 5s, data-home-state + image hosts; isolated hold test: move + purge, poll 2s for 90s, compare sale.status
# API cache check: move in DB, GET :3001/sales straight away (stale before the catalogue:* drop)
# Playwright PerformanceObserver for the LCP element per state and profile
node --test scripts/ci/home-lighthouse/*.test.mjs        # 66 pass
(cd apps/web && pnpm exec vitest run src/app/api/revalidate/route.test.ts src/lib/cache/revalidate-request.test.ts src/components/sections/home/sections/home-sections-view.test.tsx)   # 8 pass
# every static-checks guard (above); CI: runs 45443673227 (home-lighthouse 138623730540) and 45448454986
```

## Final recheck (head e288717a)

Rechecked head `e288717a` (PR base `87515672`). `origin/main` is now 5 commits ahead (`8b428be1`). The branch still merges cleanly (`git merge-tree`). One of those commits (#1700) changes `packages/domain/src/home-state.ts`, but only `HOME_SECTION_ORDER` (it adds `notableResults` to betweenSeasons and `departments` to upcoming). The resolver and `HOME_STATE_WINDOWS` are unchanged. On a local merge with `origin/main` and a rebuilt `@auction/domain`, all 66 home-lighthouse tests and the 8 web tests pass.

### Blocking items from the last recheck

1. **CI red: `route.test.ts`.** Fixed. With `route.test.ts` put back to its `3573d365` version, it fails again (1 failed, 3 passed). On the head, `route.test.ts`, `revalidate-request.test.ts` and `home-sections-view.test.tsx` pass (8 of 8). In CI, all 8 `web vitest` shards are green.
2. **States drifted.** Fixed. CI job `home-lighthouse` 138640632552 (run 45448454986) logs "The home page shows the <state> state." for all five states. Every pair took between 22 and 31 readings, and each pair saw only its planned state. The log ends with "Every state held while it was measured". Each guard was reverted on its own and the tests run:
   - `LIFECYCLE_EXECUTION_OWNER: worker` removed from the job: `workflow.test` fails (1).
   - The API cache key pattern changed from `catalogue:*`: `api-cache.test` fails (3).
   - `driftFrom` made to return nothing: 2 tests fail.
3. **Pictures.** Fixed. In CI, every pair loaded 8 to 15 pictures, all from `test.lax.bid:8443`, all HTTP 200, and none from Unsplash. Each check was reverted on its own:
   - Each of the three `imageProblems` checks (picture from another host, non-200 picture, no picture) disabled in turn: 1 test fails each.
   - The `sale.cover_images` rewrite removed: 1 test fails. This closes the test gap from the last recheck, because the sale and lot updates are now asserted separately.
   - The `media_asset` upsert neutralised: 1 test fails.

Findings 1 to 7 and the nits from the first review were each proven by a revert in the last recheck. The code behind them has not changed since, apart from `move-sales.mjs`, which now moves only status and dates, and its tests still pass.

### CI-equivalent checks (local, on the head)

- `node --test scripts/ci/home-lighthouse/*.test.mjs`: 66 pass. The full "CI script unit tests" step: 163 pass, 0 fail, 2 skipped (both pre-existing).
- Every static-checks guard passes:
  - `biome check .`, queue registry, ui-guardrails, client-boundary, admin-capability-drift, web-guardrails, web-hop-links, lib-admin-boundaries, staff-legacy-shell, bid-public-kit, web-barrel-imports, staff-route-composition, staff-list-template, datetime, e2e-portfolio, **e2e-tags**, z-schema-transform, test-mocks, client-copy, brand-name, seller-commission, compositor, route-js-budget, legal-names.
  - `lint:deps`, check-layers, check-shop-api-layers, shop-architecture, seo-migration, docker-patches, identity-exit-criteria, reusable-workflow permissions, orphan scripts, identity lockfile and route DIP coverage.
- `tsc --noEmit` for apps/web: only the pre-existing TS2307 `@auction/api/app`. In CI, `static-checks` (including `turbo typecheck --affected`) is green.
- CI on this head: all 43 check runs succeeded or were skipped as expected, and `ci-result` is green.
- Screenshots: none taken, because the PR has no visual change. The only UI change is the `data-home-state` attribute, which `home-sections-view.test.tsx` covers.

### Measured (CI run 45448454986, medians of 3)

| State | Mobile LCP / TBT / CLS (report-only) | Desktop LCP / TBT / CLS |
|---|---|---|
| live | 6498 / 310 / 0.017 | 1306 / 0 / 0 |
| justEnded | 6620 / 359 / 0.017 | 1386 / 0 / 0 |
| upcoming | 6468 / 300 / 0.017 | 1280 / 0 / 0 |
| recentResults | 6631 / 299 / 0.017 | 1315 / 0 / 0 |
| betweenSeasons | 6581 / 313 / 0.017 | 1305 / 0 / 0 |

Desktop enforces the spec budget and passes in all five states. Mobile misses LCP by about 4.5s and TBT by about 100 to 160ms in every state. It is report-only, the numbers are recorded in `budget.mjs`, and the spec's limits are not loosened. This matches the spec's H14 intent: the gate is in place, and the mobile debt is visible on every run.

### Remaining (non-blocking, follow-ups)

- **Mobile is over budget in every state.** This is the real performance work H14 points at, and it should be tracked as its own issue, separate from this gate.
- **`run.mjs` crashes if a pair writes no reports.** If `lhci` crashes before writing any report, `median([])` is `undefined`, and `printSummary` throws on `.toFixed` before it prints the list of failures. The job still fails, because the error exits non-zero, but the readable reason is lost. Making `median` return `NaN` for an empty list would fix it. This does not hide a failure, so I did not push it.

### Commands run

```
git fetch origin main review-notes-pr1698-review pull/1698/head:pr1698 && git checkout pr1698
git merge-tree --write-tree origin/main pr1698          # clean
pnpm install --frozen-lockfile && pnpm turbo run build --filter='./packages/*' --concurrency=2
node --test scripts/ci/home-lighthouse/*.test.mjs        # 66 pass; then each revert above (git checkout -- . after each)
(cd apps/web && pnpm exec vitest run <route, revalidate-request, home-sections-view> --maxWorkers=2)   # 8 pass; route.test at 3573d365: 1 fails
<the static-checks guard commands, one by one>           # all pass
<the "CI script unit tests" command from ci.yml>         # 163 pass, 2 skipped
(cd apps/web && pnpm exec tsc --noEmit -p .)             # pre-existing TS2307 only
local merge with origin/main, rebuild @auction/domain, rerun the node and web tests   # 66 + 8 pass (merge not pushed)
# CI: check runs for e288717a, home-lighthouse job 138640632552 log read via the GitHub API
```

Verdict: SHIP
