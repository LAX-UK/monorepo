# Review: PR #1703, fix intermittent worker_app integration test failures

Reviewed head `37e6ddf2` against `origin/main` `87515672`. I added one comment-only commit, `84e25688`, on the PR branch (Finding 1).

## Summary

The flake is real and I reproduced it on `origin/main`. I ran the CI `Worker repositories as worker_app` list repeatedly on one reused Postgres 16 database. Runs 1–4 passed and runs 5–9 all failed, with three distinct failure modes:

- `closeOpenForEventTypes` closed 3 deliveries with `limit: 2`, and the later `supersededDeliveriesClosed` 1→0 failure followed from it.
- The live file's stock-code year: `-NEW-25-0002` was expected but `-NEW-26-0002` was issued.
- `duplicate_stock_code` from the sync file's artist code.

On the PR head:

- 10 consecutive runs on that same dirty reused database: all green (21 files, 708 tests).
- 2 runs on freshly created databases: both green.

The fixes do not weaken any assertion, skip any test, or loosen any expectation. The one production change, materialising the picked rows in a CTE, is a genuine bug fix. Its only behavioural effect is that `limit` is now honoured.

The stated causes were partly wrong, and the code comments repeated the errors:

- **Over-close.** The PR says it happens "when other sessions touch the table at the same time". It does not need concurrency. It reproduces deterministically in a single session once the planner picks a Nested Loop Semi Join.
- **Year flip.** The PR says other files record live runs dated 2026-11-23. They do not: the only 2026 run is a `dry_run`, which R3's `mode = 'live'` query ignores. The year flips because the live file's own earlier passes accumulate on a kept database. It cannot happen on a fresh CI database.

The fixes are correct regardless. I corrected both comments on the PR branch (comment-only).

## Findings

1. **Wrong mechanism in the production comment, fixed on the PR branch.**
   - Where: `packages/persistence/src/repositories/drizzle-domain-event-delivery.repository.ts:229` and `apps/worker/src/integrations/zoho/catalogue/catalogue-live.integration.test.ts:189`.
   - Failure scenario: a future maintainer reads "when other sessions touch the table" and decides a single-worker path is safe with the `IN (SELECT … LIMIT … FOR UPDATE SKIP LOCKED)` form. It is not safe. In one transaction with 3 open rows, main's statement returns `UPDATE 3` for `LIMIT 2`. The plan is a Nested Loop Semi Join with the subquery rescanned per outer row. Each rescan skips the rows this statement already updated (self-modified) and pulls the next one. The materialised form returns `UPDATE 2`.
   - When the plan flips: on a fresh DB, where `domain_event_delivery` has never been analysed, the plan is a HashAggregate and the subquery runs once. After autoanalyze records the table, it becomes the nested-loop plan. That is why the failure is intermittent.
   - The live-file comment likewise blamed "another file's passes" for the year change.
   - Fix: both comments reworded to the observed cause in `84e25688`. No code change.

2. **Same latent over-limit pattern elsewhere (pre-existing, not in this PR's scope).**
   - Where: `apps/api/src/container/adapters/drizzle-data-request-held-erasures.ts:70`.
   - What: `claimDue` uses `UPDATE … WHERE hold."reference" IN (SELECT … LIMIT ${limit} FOR UPDATE SKIP LOCKED)`.
   - Failure scenario: once the table is analysed as small, the planner can pick the same Nested Loop Semi Join. A claim of `limit` holds then leases more than `limit`.
   - Fix: the same `WITH picked AS MATERIALIZED (…) UPDATE … FROM picked` rewrite, in a follow-up.

## Nits

- **Year boundary on kept databases.** `catalogue-live.integration.test.ts:699`: `issuedYear()` reads the clock at assertion time, which is one `pass()` (one day) after the concurrent block that usually issues `pTwin`. If a kept local database ever drifts so that the block runs on 31 December, the assertion expects the next year. This cannot happen in CI: on a fresh DB the clock stays around 2025-11-25..2025-12-10. Locally it would fail once per year of drift, roughly every 20+ reruns.
- **Artist-code loops never terminate if the prefix space fills.** The artist-code pickers loop forever if all 676 codes for their prefix are taken. The sync (`X`) and migration (`Q`) files never delete their `artwork_register` rows, so each run on a kept DB permanently consumes one code. The same shape already exists in the live (`Z`) and order-run-facts (`Y`) files. A bounded loop with a clear error would be friendlier.
- **Free-code check is check-then-use.** The pick is not atomic. With distinct prefixes per file this can no longer cause cross-file collisions. `QRC` from `worker-store-role-contract` sits in the `Q` space, but that file does not persist it (no `Q` codes were left in the registry after 9 runs).
- **Other worker_app files outside CI.** 18 other `apps/worker` integration files that use `DATABASE_URL_WORKER` are not in any CI workflow, for example `src/integrations/crm/crm-readers.integration.test.ts`, `crm-shop-enquiry-reader.integration.test.ts` and `src/finance/accounting/*-books.integration.test.ts`. They predate this PR, but they are worth an audit since this PR shows such files rot (the CRM fixture had been violating a constraint unnoticed).
- **No guard on the over-close itself.** No test pins the over-close independently of planner stats. A persistence-level test that runs `ANALYZE domain_event_delivery` on an empty table before closing with `limit < open` would fail deterministically against the old query.

## Checked and correct

- **Production change.**
  - `WITH picked AS MATERIALIZED (… FOR UPDATE OF d2 SKIP LOCKED) UPDATE … FROM picked WHERE d.id = picked.id` executes the pick once.
  - `picked.id` is unique, so the join cannot duplicate rows, and `RETURNING d.id` counts the rows actually closed.
  - The production caller (`catalogue-migration-service.ts:619`) pages until `n < SUPERSEDED_PAGE_SIZE`. Its behaviour is unchanged except that pages are now exact.
  - The persistence delivery-repository integration test passes.
- **No weakening of tests.**
  - No assertion was removed or loosened and no test was skipped.
  - The stock-code expectation still pins an exact code. The year it expects is computed from the test clock independently of production. Production derives it from `ctx.now` (`assess-original.ts:206`), so the oracle is faithful.
- **`zid()`.** It now adds 6 random digits. That removes same-millisecond id collisions across files loaded together. The resulting ids are 23 digits, and nothing validates Zoho id length.
- **Artist codes.**
  - The sync file moved to the `X` prefix, with migration on `Q`, live on `Z` and order-run-facts on `Y`. No two files share a prefix.
  - Each file checks both `artwork_code_registry_artist` and `artwork_register`.
  - The `i * 7` step is coprime with 676, so the loop visits every code.
  - `originalCode` and `G()` are evaluated after `beforeAll` sets the code; `G` is a closure.
- **CRM deal-naming fixture.**
  - On main, `beforeAll` fails with `violates check constraint "shop_order_line_target_xor"`, so the test was effectively dead.
  - Now the line has exactly one target (a product variant, kind defaults to `goods`), satisfying the constraint.
  - The assertion is unchanged: a variant has no artwork, so `stockCode` and `artworkKind` are null.
  - Cleanup deletes only rows keyed by ids the file generated: line by `order_id`, then order, variant, product and guest, in FK-safe order.
  - The file tests `worker_app` column grants on Shop tables, so it belongs in the `Worker repositories as worker_app` list, where it now runs.
- **Cleanup scope.** The PR adds no cleanup that touches rows it did not create. Existing cleanups are unchanged and remain keyed on per-run ids, tags or consumers.
- **Static guards.** Every guard in `ci:verify`'s static portion passes: biome plus all the `lint:*` and `ci:*` checks listed below. `turbo typecheck lint` for `@auction/worker` and `@auction/persistence` also passes.

## Commands run

```
service postgresql start; createdb auction_ci            # Postgres 16, CI env (worker_app/postgres)
pnpm install --frozen-lockfile
pnpm turbo run build --filter=@auction/worker^... --filter=@auction/db...
pnpm --filter @auction/db db:migrate
pnpm --filter @auction/db exec tsx scripts/seed-worker-role-contract-probes.ts
pnpm --filter @auction/db db:roles
# the exact CI step, read from .github/workflows/ci.yml:
pnpm --filter @auction/worker exec vitest run --maxWorkers=2 <Worker repositories as worker_app list>
```

| Code | Database | Runs | Result |
| --- | --- | --- | --- |
| `origin/main` | reused `auction_ci` | 9 | runs 1–4 green; runs 5–9 failed (1–3 failing tests each: delivery limit 2→3 and its knock-on 1→0, stock-code year 25→26, `duplicate_stock_code`) |
| `origin/main` | fresh `auction_fresh3`, `_fresh4`, `_fresh5` | 3 | all green |
| PR `37e6ddf2` | same dirty reused `auction_ci` | 10 | 10/10 green (21 files, 708 tests) |
| PR `37e6ddf2` | fresh `auction_fresh1`, `_fresh2` | 2 | 2/2 green |

Further checks:

```
# single-session repro of the over-close (psql): main form -> UPDATE 3 for LIMIT 2; materialised form -> UPDATE 2
EXPLAIN of main's statement: Nested Loop Semi Join on the analysed DB, HashAggregate on a fresh DB
select kind, mode, min/max(started_at) from zoho_catalogue_sync_run   # fresh DBs: live runs only 2025-11-25..2025-12-10
vitest run src/integrations/crm/crm-deal-naming-reader.integration.test.ts (on main)   # shop_order_line_target_xor violation
pnpm --filter @auction/persistence exec vitest run src/repositories/drizzle-domain-event-delivery   # 2 passed
pnpm exec biome check . ; pnpm lint:{ui-guardrails,client-boundary,admin-capability-drift,deps,layers,web-guardrails,
  web-hop-links,lib-admin-boundaries,staff-legacy-shell,bid-public-kit,web-barrel-imports,datetime,
  staff-route-composition,z-schema-transform,e2e-portfolio,e2e-tags,test-mocks,client-copy,brand-name,
  seller-commission,compositor,route-js-budget,legal-names}; node scripts/lint-queue-registry.mjs;
  pnpm ci:{shop-architecture,seo-migration,docker-patches,identity-boundary,identity-extractability,identity-exit-criteria}   # all exit 0
pnpm turbo run typecheck lint --filter=@auction/worker --filter=@auction/persistence   # 31/31 ok
```

Verdict: SHIP
