Verdict: FIX FIRST

# Review of PR #1693: Zoho catalogue master 4c, artist, collection and maker code registries

Reviewed head `1ea467da` (branch `feat/zoho-catalogue-4c-code-registry`, base `main`). The merge-base is `55e6c94c`; `origin/main` is one commit ahead (`3b8aa2a9`, CSW-107, not related), and the PR merges into it cleanly. The PR branch was not changed.

Scope against the design: `docs/design/zoho-catalogue-master.md` section 8 row 4 ("Conventions: artist, collection and maker registry screens (Administrator adds; no rename)") and section 10.4 ("Registry screens in LAX Admin" → PR 4). The PR delivers that row's registry part only. The other row 4 items (labels, QR, HoldCard, gallery sale) are left to #1689, #1690 and later PRs, and the PR body says so.

**Stacking.** The PR is **not** stacked on #1690. It branches from `origin/main` and uses only components already in `@auction/staff-ui` on main (`ListPage`, `StaffFormDialog`, `FormErrorSummary`, `Field`, `EnumSelect`, `TextInput`, `SegmentedControl`, `StaffButton`, `StaffDate`, `CopyableId`, `PrimaryCell`). It needs none of #1690's kit (`HoldCard`, `ConflictCard`, `CatalogueChanges`, "Open in Zoho"), so building it without #1690 is correct.

## What I ran (in a detached worktree of the PR head)

| Check | Result |
| --- | --- |
| `vitest --maxWorkers=2` shop-api `admin-code-registry.routes.test.ts` + `src/application/artwork-register` | 219 passed; the 4 Postgres tests were skipped without a database (run separately below) |
| Postgres integration `code-registry.service.integration.test.ts`, run as `shop_app` against a local PG 16 after `db:migrate` + `db:roles` | 4/4 passed |
| shop-admin `src/components/from-zoho` + `src/server/domain` | 66 files, 866 passed |
| `packages/db` `migrate-roles.test.ts` | 71 passed |
| `packages/shop-domain` / `packages/shop-contracts` | 1406 / 131 passed |
| `turbo typecheck` (shop-api, shop-admin, shop-contracts, shop-domain, db) | 32/32 ok |
| `turbo build` shop-api + shop-admin | ok |
| `biome check` on the touched apps and packages | ok |
| `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `deps`, `layers`, `lib-admin-boundaries`, `staff-legacy-shell`, `datetime`, `staff-route-composition`, `staff-list-template`, `e2e-tags`, `test-mocks`, `client-copy`, `brand-name`, `compositor`, `bid-public-kit`, `lint-queue-registry` | all exit 0 |
| `db:migrate`, then `db:roles` (twice: idempotent) | ok. `shop_app` = INSERT, SELECT on the three registries; `worker_app` = INSERT, SELECT; no UPDATE/DELETE for either |
| Rollback probe: `origin/main`'s `migrate-roles.ts` run over the PR's grants | `shop_app` goes back to SELECT only, so rolling back the code and re-running `db:roles` is clean |
| GitHub checks on `1ea467da` | everything finished is green; `test`, `browser-gates` and `shop-v1-phase-smoke (admin-routes)` were still running at review time |
| Screenshots and axe (WCAG 2.0/2.1/2.2 A and AA, axe-core 4.10) through a local render harness of the real `ShopAdminShell` + `CodeRegistryList` with fixtures: artists, collections and makers lists; empty state; read-only; the add dialogs empty and with errors. Light, dark and 375px | 0 serious or critical violations, 0px horizontal overflow on all 21 views, fonts are Outfit/Montserrat only (plus monospace for codes) |

I did not run the staging Playwright spec (`e2e/code-registry.spec.ts`), because it needs the full signed-in stack. See finding 2.

## Findings

1. **[Blocker, correctness: "never reused" is not enforced against codes already issued]** `CodeRegistryService.addArtist` checks a new code only against the **stored** registry (`writes.read()`). The catalogue sync checks against the stored registry **plus** what the register's existing stock codes imply (`storedWithDerived` / `createStoredOrDerivedCodeRegistryReader` in `apps/worker/src/integrations/zoho/catalogue/drizzle-derived-code-registry.reader.ts`). So an Administrator can give a new artist a code that is already printed on another artist's issued stock codes.
   - I confirmed this against Postgres. Two register rows: Artist X with stock code `LAX-ORI-QZX-GAC-26-0001`, and Artist Y. `addArtist({ zohoArtistId: Y, code: "QZX" })` **succeeds**. After it, `planRegistryBackfill(register, stored)` adds nothing for X and reports `artist_code_on_several_artists: QZX`. X's `QZX` stock codes now resolve to Y in the registry the sync uses, and X's collections can no longer be derived.
   - Before the backfill has stored anything, the same gap makes the "Choose an artist" list (`uncodedArtists`) offer **every** artist in the register, including artists whose code is already set by their stock codes. Giving one of them a second code makes that artist "under two codes", which the design also forbids.
   - Fix: run the `checkNew…` rules against the same effective registry the sync uses (stored plus derived from the register, read in the same transaction). Leave artists whose code is derivable out of `uncodedArtists`, or show them already coded. Add an integration test for the scenario above. Simpler alternative: refuse adds until the backfill has stored entries (`hasEntries()`), and still check against the register's codes.

2. **[Should fix, test gate] The new Playwright spec runs in no CI job.** `.github/workflows/e2e-pr.yml` runs only `pnpm --filter @auction/shop-admin test:e2e:a11y`, which lists named spec files, and `e2e/code-registry.spec.ts` is not in that list (the PR body says it was left out to avoid a `package.json` conflict with #1689). The "@a11y" axe-in-both-themes and 375px checks in this PR are therefore never enforced. Add it to `test:e2e:a11y`. The conflict with #1689 is a one-line rebase. Or record a follow-up ticket that blocks merge of the last PR 4 part.

3. **[Should fix, consistency] The name shown and the name stored can differ.** `uncodedArtists()` labels each artist with the register's most common spelling (`mode() WITHIN GROUP`). `registerArtistName()`, used for the stored row, takes the alphabetically first spelling (`ORDER BY artist_name LIMIT 1`). When Zoho has two spellings, the Administrator chooses "Noor Al-Rashid" but "Noor Al Rashid" is stored permanently, and it can never be renamed. Use the same rule in both places, ideally one shared query.

4. **[Should fix, UX for a large registry] There is no search in the artist picker or the lists.** The "Choose an artist" `EnumSelect` lists every uncoded artist, which before the backfill (finding 1) is the whole register. The lists have `filtered={false}` and no search. With hundreds of artists, staff cannot easily find one. Use the kit's searchable combobox for the picker, and the existing `ListPage` search for the lists (by code or name). Acceptable as a follow-up if finding 1 shrinks the picker.

5. **[Nit, dates] "Added" shows no year** ("Fri 20 Nov"). Registry entries are permanent and will be read years later. Pass a format that includes the year to `StaffDate` (it is the kit's `@auction/datetime` wrapper, and `lint:datetime` passes). A date with the year on hover would also work.

6. **[Nit, database guard] "Never renamed" relies on grants.** `shop_app` and `worker_app` have no UPDATE or DELETE. That is verified (42501 in the integration test, and `information_schema` after `db:roles`), but the owner role can still change a row, and a later `migrate-roles` edit could re-grant UPDATE. Consider a small trigger in a future migration that raises on UPDATE or DELETE of `artwork_code_registry_*`. This would need its own migration number after #1689 (see 8). Not blocking: this PR rightly adds no migration.

7. **[Nit, copy] The artist and collection code hints end with "It cannot be changed later"; the maker hint does not.** The dialog descriptions already say "never renamed or reused", so the copy is mostly consistent. Optional: use the same closing sentence for all three hints.

8. **[Info, migrations and other PRs] No migration in this PR**, so it cannot collide on numbering.
   - **#1689's head currently adds `0413_shop_gallery_sale.sql` and `0413_rollback.sql`**, which collide with main's `0413_zoho_catalogue_flip`, and GitHub marks #1689 `dirty`. That is #1689's to renumber (to 0414 as planned). It is not caused by this PR.
   - #1692, #1690 and #1691 add no migrations.
   - Three-way merges of this head with #1690, #1691 and #1692 are clean. With #1689, the shared files (`migrate-roles.ts` and its test, `container.ts`, `app.ts`, `admin-route-deps.ts`, `test-app-deps.ts`, `shop-contracts/index.ts`, `docs/integrations/zoho.md`) auto-merge. The only conflicts are #1689's own drizzle files against main.

## What is right

- **Permissions are enforced on the server.** The new `artwork_code_registry.manage` capability is Administrator-only (`ADMINISTRATOR_ONLY_CAPABILITIES`, with a test). Every POST runs `requireShopStaffCapability` and then `requireRecentAuthentication`. The route test probes every role in `SHOP_STAFF_ROLES` and expects 403 with the service not called. Reads need `artwork_register.read`. The UI only hides the button (`StaffButton requires=`), and the read-only view shows the "View only" badge and "An Administrator adds…" copy.
- **Step-up.** `/admin/v1/artwork-code-registry` is in `SHOP_ADMIN_STEP_UP_PATHS`, and the BFF applies it only to non-GET requests (`admin-proxy-policy.ts`), so reading is not blocked.
- **Uniqueness and no reuse in the database (within the registry).** Primary keys are artist `code`, `(artist_code, code)` for collections and maker `code`. There is a unique index on `zoho_artist_id`. CHECK constraints match the shared patterns, including `GEN` being refused. The FK is `ON DELETE RESTRICT`. Inserts are `ON CONFLICT DO NOTHING` with a count check, so a concurrent add is a 409, not a silent success. Finding 1 is the gap *outside* the registry tables.
- **Audit.** One `shop_admin_audit` row per add, in the same transaction as the insert and the idempotency record. A refusal rolls back all three, so retrying with the same key after fixing the code works.
- **No rename.** There are no PATCH, PUT or DELETE routes (tested as 404), no row actions, and rows open nothing (Playwright and unit tests).
- **Form-errors rule.** On submit with 2 or more fields, there is a `FormErrorSummary` with links, plus inline errors beside each field. API validation issues and 409s are mapped to the Code field. Each field's error clears when it is edited.
- **Loading, empty and error states.** `ListPage loading`, per-registry empty states with copy for those who can add and those who cannot, `disabledReason` when nothing can be added, and `AdminFailedPage` when the fetch fails.
- **One LAX identity.** Only the staff-ui kit, the established From Zoho frame (`useQueueFrame` tabs), Montserrat/Outfit, no Bid navy, and nothing new in the design. `docs/integrations/zoho.md` is updated.

## Fixes after review

Branch `feat/zoho-catalogue-4c-code-registry`, now at `9ba86e66`. `origin/main` (`3b8aa2a9`) was merged in first (`1922f904`, no conflicts, not rebased). Each fix was pushed on its own.

1. **[Blocker] "Never reused" against issued codes**: fixed in `22aa6fff`.
   - `effectiveCodeRegistry(stored, rows)` is now in `@auction/artwork-register-contracts`, and the worker's `storedWithDerived` calls it, so the sync and LAX Admin use one rule.
   - `CodeRegistryService` reads the register's stock codes in the same transaction and runs the `checkNew…` rules against that effective registry.
   - It also refuses any artist code, or artist and collection pair, that is printed on an issued stock code (`issuedRegistryCodes`), including codes the backfill could not place (no Zoho artist, or a code on two artists).
   - `uncodedArtists` leaves out every artist already coded in the effective registry.
   - A collection under an artist known only from stock codes, not yet stored (the foreign key), is refused on `artistCode` with a clear message instead of a 500.
   - Tests: `code-registry-effective.test.ts` (contracts). In the Postgres integration test, your scenario: Y taking X's printed code gets a 409; X refused a second code with a 409 and not offered; a code on a stock code with no Zoho artist gets a 409; X's printed collection gets a 409; a new collection under unstored X is refused on `artistCode`. The test fixtures now use legacy stock codes for "uncoded" artists, and `freeArtistCode` avoids printed codes.
2. **[Should fix] The spec runs in no CI job**: fixed in `581f72ad`. `e2e/code-registry.spec.ts` is added to `test:e2e:a11y`. Test: `src/e2e-gates/a11y-e2e-run.test.ts` fails if any spec with `@a11y` tests is missing from that run.
3. **[Should fix] The name shown and the name stored differ**: fixed in `22aa6fff`. One query (`registerArtistNames`: most common spelling, then the first alphabetically, using `DISTINCT ON` over counted spellings) feeds both the picker and `registerArtistName`. Test: an integration test with "Noor Al-Rashid" ×2 and "Noor Al Rashid" ×1 checks that the picker and the stored row both say "Noor Al-Rashid". The old alphabetical rule would have stored "Noor Al Rashid".
4. **[Should fix] No search**: fixed in `8174413f`.
   - Each list has the kit's `TableSearch` (live, full width) over code, name, the collection's artist name and code, and the Zoho artist ID, with the "Search: …" chip, Clear filters and `filtered`.
   - Both artist pickers are now the kit's searchable `EntityPicker`, in place of `EnumSelect`.
   - Tests: `searchCodeRegistryRows` unit test; a list test for search, filter and clearing by the chip; the add-artist test now types "noor" in the picker and checks that the other artist is filtered out.
5. **[Nit] "Added" has no year**: fixed in `ac0adc4b`. The kit's `StaffDate` gains `withYear` (`formatStaffDateWithYear`, built on `@auction/datetime` `formatWeekday` and `formatDate`, in London time). The registry lists use it. Tests: `format.test.ts` (including a BST day boundary), and the list test expects "Fri 20 Nov 2026".
6. **[Nit] Database guard for "never renamed"**: fixed in `9ba86e66` with migration `0415_artwork_code_registry_append_only`.
   - BEFORE UPDATE OR DELETE (per row) and BEFORE TRUNCATE triggers on all three registries raise 23001 for every role, the owner included. INSERT is unchanged.
   - Numbered after main's 0413 and #1689's 0414. The journal `idx` is 406, `when` is 1814097600000, which leaves 1814011200000 free for #1689. Whichever merges second bumps `idx`.
   - `0415_rollback.sql` drops only the triggers, the function and the ledger row, and keeps every code. There are no new tables, so no grant changes.
   - Tests: `migration-0415-…test.ts` (contract: journal order, ledger row, every table guarded, rollback drops each guard and no data) and `migration-0415-….integration.test.ts` (as the owner: UPDATE, DELETE and TRUNCATE refused on each table, INSERT allowed, rollback then re-apply).
   - Probes: `db:migrate`, `db:roles` twice (idempotent); the real `0415_rollback.sql` via psql (triggers 0, ledger back to 0413), then `db:migrate` again (triggers 6), then `db:roles`. The shop-api registry integration test and the worker catalogue tests (142) pass with the triggers in place. `docs/integrations/zoho.md` is updated.
7. **[Nit] Copy**: fixed in `fc7d5917`. The maker hint now ends "It cannot be changed later." like the others. Test: `code-registry.vm.test.ts` checks every registry's hint.
8. **[Info] Migrations and other PRs**: no action needed in this PR, apart from the 0415 numbering noted in 6.

**Re-run after the fixes** (`--maxWorkers=2`, local PG 16, migrated and with roles applied):

- Test suites:
  - shop-api: routes and `artwork-register`, 269 tests, including the 6 Postgres tests.
  - shop-admin: `from-zoho`, `server/domain` and `e2e-gates`, 870 tests.
  - staff-ui: 833 tests.
  - artwork-register-contracts: 705 tests.
  - shop-domain: 1406 tests.
  - shop-contracts: 131 tests.
  - `packages/db`: 257 files.
  - Worker `zoho/catalogue`: 142 tests.
- `turbo typecheck` and `turbo build` for shop-api, shop-admin and worker: ok.
- `biome check .`: ok. Its only 3 warnings are in `changes-table.contrast.test.ts`, which this PR does not touch.
- Every `lint:*` in `ci:verify`, `lint-queue-registry` and `ci:shop-architecture`: exit 0.
- Screenshots and axe-core in a temporary local harness of `CodeRegistryList` (not committed):
  - Views: artists with search, collections, makers, empty, read-only, the add dialog with errors, and the picker with search.
  - Light and dark, at 1280px and 375px.
  - Result: 0 serious or critical violations, 0px overflow, fonts Outfit and Montserrat only, plus monospace for codes.
- Not run: the staging Playwright spec, which needs the full stack.
- PR body: updated to match these changes, with the generated footer removed.

## Final recheck (head 9ba86e66)
Verdict: SHIP

Rechecked PR head `9ba86e66` (base `origin/main` `3b8aa2a9`, which the head contains). I read the whole review and "Fixes after review" and checked each blocking item on this head. The PR branch was not changed. Postgres 16, a fresh database, least-privilege roles, `--maxWorkers=2`. No Zoho org was called.

The DB and test checks ran twice. Once on the head itself, and once on a local trial merge of this head with #1689's current head (`38055dd7`, the 0414 migration and the e2e fix). The trial was never committed or pushed. It shows how the code will run once #1689 is in.

### Blocking items

| Item | Status | Evidence |
| --- | --- | --- |
| Administrator-only add, server side | Holds | Each of the three POST routes runs `requireShopStaffCapability(request, "artwork_code_registry.manage")`, then `requireRecentAuthentication`, then `requireIdempotencyKey`. The capability is granted to `shop_admin` only (`staff-capabilities.test.ts`). The route test probes every role and expects 403 with the service not called. GET needs `artwork_register.read`. There are no PATCH, PUT or DELETE routes. |
| "Never reused" against issued stock codes (old finding 1) | Fixed | `CodeRegistryService` reads the register in the same unit of work and checks against `effectiveCodeRegistry` plus `issuedRegistryCodes`. The worker's sync uses the same rule. Integration test `code-registry.service.integration.test.ts`, run as `shop_app`, passes, including the reuse scenario from the first review. |
| Uniqueness in the database | Holds | Primary keys: artist `code`; collection `(artist_code, code)`; maker `code`. There is a unique `zoho_artist_id`, the CHECK patterns, and the FK is `ON DELETE RESTRICT`. A concurrent add returns 409 (`ON CONFLICT DO NOTHING` plus a count check). |
| No rename or reuse in the database | Fixed (0415) | Probe as the **owner**: `UPDATE`, `DELETE` and `TRUNCATE … CASCADE` are each refused with `23001 … is append-only`. INSERT works. As `shop_app`, UPDATE and DELETE are refused with `permission denied`, and INSERT works. Six triggers are installed. |
| Audit trail | Holds | `tx.audit.append` runs in the same `uow.run` as the insert and the idempotency record (`withAdminIdempotency`). A refusal rolls back all three. |
| Staff UX easy | Holds | Live search over code and name, with a "Search: …" chip. The artist picker is a searchable `EntityPicker` that filters as you type. The page copy says what a code is and that it is never renamed. The read-only view says who can add. "Added" shows the year ("Fri 20 Nov 2026"). |
| Form-errors rule | Holds | Checked in the real dialog. A failed submit shows a `FormErrorSummary` with links ("There is a problem · Artist: Choose the artist. · Code: Enter the code."), inline errors beside each field, and focus on the summary. API issues and 409s map to the Code field. |
| Loading / empty / error states | Holds | `ListPage loading={pending}`. Each registry has an empty state, with different copy for someone who can add and someone who cannot. `disabledReason` shows when nothing can be added. `AdminFailedPage` shows on a failed fetch. |
| a11y | Holds | axe-core (WCAG 2.0/2.1/2.2 A and AA) found **0 serious or critical** violations on all 32 views (below). The `@a11y` spec `e2e/code-registry.spec.ts` is in `test:e2e:a11y`, and `a11y-e2e-run.test.ts` guards that list. |
| Screenshots light / dark / 375px | Done | See "Screenshots" below. |
| Migration 0415 after main's newest and after #1689's 0414 | Holds | Main's newest is `0413_zoho_catalogue_flip` (`when` 1813924800000). #1689's `0414_shop_gallery_sale` is 1814011200000. This PR's `0415_artwork_code_registry_append_only` is 1814097600000, later than both. `migrate-runner.ts` refuses a history that is missing an earlier timestamp, so the merge order is enforced: a wrong order fails the deploy instead of skipping 0414. |
| Rollback | Holds | The real `0415_rollback.sql` was run twice through psql. The first run dropped 6 triggers and the function and deleted 1 ledger row. The second run was a no-op (`DELETE 0`). Registry rows were kept (2 before, 2 after). The journal is back to 0414 (`max(created_at)` 1814011200000), and `shop_gallery_sale` is untouched. `db:migrate` then reapplied 0415 (6 triggers), and `db:roles` ran clean. |
| Grants + `db:migrate`, `db:roles` | Holds | On the trial merge, `db:migrate` applied the ledger 404 → 405 → 406 (0414) → 407 (0415). `db:roles` ran twice and is idempotent. Grants: `shop_app` has `INSERT,SELECT` on all three registries; `worker_app` has `INSERT,SELECT`; nobody has UPDATE or DELETE. `shop_gallery_sale` gives `shop_app` `INSERT,SELECT,UPDATE`, as #1689 intends. |
| CI | Green | All 41 check runs on `9ba86e66` succeeded, including `browser-gates`, `test`, `build`, `static-checks`, the shop-v1 smokes and `ci-result`. `art-browser-gates` was skipped by path filter. |

### Tests and checks (trial merge with #1689, `--maxWorkers=2`, Postgres)

| Check | Result |
| --- | --- |
| shop-api `src/application/artwork-register` + `admin-code-registry.routes.test.ts` (with Postgres, as `shop_app`) | 269/269 |
| `packages/db`: `migration-0413/0414/0415` (unit + integration), `migrate-roles`, journal | 98/98. The 0415 integration test ran; it was not skipped. |
| worker `src/integrations/zoho/catalogue` (Postgres, as `worker_app`) | 142/142 |
| shop-admin `from-zoho`, `server/domain`, `e2e-gates` | 888/888, including the `@a11y` list guard with both specs |
| staff-ui / artwork-register-contracts / shop-contracts / shop-domain | 833 / 705 / 131 / 1414 |
| `turbo typecheck` for shop-api, shop-admin, worker and their dependencies | 71/71 |
| `biome check .` | clean |
| `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `layers`, `lib-admin-boundaries`, `staff-legacy-shell`, `deps`, `e2e-tags`, `e2e-portfolio` | all exit 0 |

### Screenshots

I rendered the real `CodeRegistryList` and `CodeRegistryDialog` on a throwaway page in LAX Admin (`next dev`, fixtures, not committed, removed afterwards). Eight views: artists, collections, makers, empty, read-only, search ("noor"), the add dialog after an empty submit, and the artist picker searching "noor". Each view in light and dark at 1280px and 375px makes 32 shots.

- 0px horizontal overflow on every shot.
- The dialog is 440px wide at 1280px and 343px at 375px.
- At 375px the rows become cards, and the search leaves one card (Noor Al-Rashid · NAR).
- Fonts are Outfit and Montserrat, plus monospace for codes. Next's dev overlay font is the only other one.
- Both themes are legible.
- Focus lands on the error summary after a failed submit, at both widths and in both themes.

### Before merging (after #1689 merges; not a defect of this head)

Merging #1689 first makes this branch conflict in two places. The trial merge resolved both:

- `packages/db/drizzle/meta/_journal.json`: keep #1689's `0414_shop_gallery_sale` at `idx` 406, and move this PR's 0415 entry to `idx` 407 with its `when` unchanged.
- `apps/shop-admin/package.json` `test:e2e:a11y`: list both `e2e/gallery-sales.spec.ts` and `e2e/code-registry.spec.ts`.

Merge `origin/main` in (do not rebase), resolve both as above, and wait for CI to go green again. Every check above passed on that resolution.

Not run: the staging Playwright spec against the full signed-in stack. CI's `browser-gates` runs it, and it is green on this head.

## Conflict resolution (after #1689/#1690)

Verdict: SHIP

Merged `origin/main` (fdeb00ba, which has #1689, #1690 and #1691) into `feat/zoho-catalogue-4c-code-registry` at 9ba86e66 with a merge commit, no rebase. The result is 0168b172, pushed with a normal push.

### Files in conflict

- `packages/db/drizzle/meta/_journal.json`: main's `0414_shop_gallery_sale` stays at `idx` 406 (`when` 1814011200000). This PR's `0415_artwork_code_registry_append_only` comes after it at `idx` 407, with its own `when` 1814097600000 unchanged, which is later than 0414's. Every `when` in the journal increases. The last three entries go up by one each; the older gap at 0292 was already on main.
- `apps/shop-admin/package.json` `test:e2e:a11y`: lists both main's `e2e/gallery-sales.spec.ts` and this PR's `e2e/code-registry.spec.ts`.

### Merged without conflict, checked by hand

- `0415_rollback.sql` deletes only `created_at = 1814097600000`, which is this PR's ledger row. 0414's row stays.
- No overlap with #1690's kit. #1690 added `OpenInZoho`, `HoldCard`, `ConflictCard`, `CatalogueChanges` and the `IssueList` changes under `staff-ui/src/display`. This PR only adds `formatStaffDateWithYear` and a cells tweak under `staff-ui/src/lib` and `data`. The code-registry screens copy none of the kit and do not use it, so nothing is duplicated.
- These files merged on their own: `app.ts`, `container.ts`, `admin-route-deps.ts`, `test-app-deps.ts`, `migrate-roles.ts` and its test, `zoho-register.vm.ts`, `shop-contracts` and `staff-ui` index, and `docs/integrations/zoho.md`.

### Evidence (local PG 16, merged head)

- `db:migrate` on a fresh database applied everything, and the ledger ends at 405, 406 and 407 (`created_at` 1814097600000). `db:roles` ran twice without error.
- Grant probes for `shop_app`:
  - The three `artwork_code_registry_*` tables have SELECT and INSERT only, no UPDATE or DELETE. As `shop_app`, UPDATE and DELETE are refused with "permission denied".
  - `shop_gallery_sale` (from #1689) keeps its own grants.
  - As the owner, TRUNCATE is refused by the 0415 trigger.
- Rollback with the real `0415_rollback.sql` via psql:
  - The ledger then ended at 0414 and no registry triggers were left.
  - `db:migrate` then reapplied 0415: 407 ledger rows and 6 triggers.
  - `db:roles` then ran without error.
- Tests, all with `--maxWorkers=2`:
  - `packages/db`: 261 files and 1590 tests passed against the migrated database, including the 0414 and 0415 migration tests and their Postgres probes, `migrate-roles` and the shop-app-role contract.
  - shop-api routes, app and application: 2624 passed. `code-registry.service.integration.test.ts` ran as `shop_app` with `SHOP_V1_INTEGRATION_REQUIRED=true`: 6 passed.
  - shop-admin `from-zoho`, `server/domain`, app and `e2e-gates`: 981 passed. That covers the test that every `@a11y` spec is listed in `test:e2e:a11y`.
  - `staff-ui`: 853 passed. `shop-contracts`: 131 passed. Worker `integrations/zoho/catalogue`: 161 passed.
- `turbo typecheck` (shop-api, shop-admin, worker, db, staff-ui, 39 tasks) and `turbo build` (shop-api, shop-admin, worker, 37 tasks) passed.
- `biome check .` found no errors.
- These lints passed: `lint:ui-guardrails`, `client-boundary`, `admin-capability-drift`, `layers`, `staff-legacy-shell`, `datetime`, `staff-route-composition`, `staff-list-template`, `e2e-portfolio`, `e2e-tags`, `client-copy`, `brand-name` and `test-mocks`, plus `ci:shop-architecture`.
- No screenshots. No UI source was in conflict; the only shop-admin conflict was the script line in `package.json`.

Not run: the staging Playwright suites. CI's `browser-gates` runs them on the merged head.

## Queue failure (gallery-sale reopen)

Verdict: SHIP

The failure is a random collision in a test fixture that is already on main. #1693 did not cause it, so #1693 is unchanged and can go back in the queue.

### What failed

In CI run 45383852240 (job `test`, main + #1693), `apps/worker/src/integrations/zoho/artwork/gallery-sale.integration.test.ts`, test "Reopen restores the artwork once Zoho no longer says Sold, and the sync leaves it", failed before it reached the reopen code:

```
Error: duplicate_stock_code
 ❯ listedOnLaxArt gallery-sale.integration.test.ts:57:27   (register.create in the fixture)
 ❯ gallery-sale.integration.test.ts:139:28
```

### Root cause

- The fixture `listedOnLaxArt()` gives every new register row the stock code `LAX-ORI-PH-GAL-26-${n}`, with `n = Math.floor(Math.random() * 9000) + 1000`.
- The file calls it four times. `afterAll` deletes only the sold-attention rows, so the register rows stay in the shared database.
- `artwork_register_stock_code_uid` is unique. `insertEntry` inserts with `ON CONFLICT DO NOTHING`, and when no row comes back and the Zoho Product id is not taken, it returns `duplicate_stock_code`.
- So when a draw repeats a number already in the database, the fixture throws exactly this error at line 57.
- The odds depend on luck, not timing. On a fresh CI database nothing else writes this code space (I searched every test in `packages/*` and `apps/worker` for `GAL`). Within one run the risk is about (0+1+2+3)/9000 ≈ 0.07%. On a reused database it grows with every run; my local database had 24 such rows after 6 runs.
- The reopen test is the last of the four calls, so it is the one most likely to hit a collision. That fits it being the failing test.

### Why #1693 is not involved

- `git diff origin/main HEAD -- apps/worker packages/persistence` on main + #1693 shows one file: `drizzle-derived-code-registry.reader.ts`.
  - There, `storedWithDerived` now calls `effectiveCodeRegistry`, which has the same body moved into `artwork-register-contracts`. The worker behaves exactly as before.
- 0415 adds triggers only on `artwork_code_registry_{artist,collection,maker}`, and only for UPDATE, DELETE and TRUNCATE. It adds no trigger on `artwork_register`.
  - Checked in `pg_trigger` after migrate: `artwork_register` has no triggers. Its unique indexes are only `pkey`, `zoho_product_id` and `stock_code`.
- The gallery-sale test, `DrizzleArtworkRegisterRepository` and the sync are byte-identical between main and #1693.

### Evidence (main + #1693 merged locally at 8f68916e, fresh PG 16, `db:migrate` + `db:roles`)

- `gallery-sale.integration.test.ts` alone, 5 runs: 4/4 passed each time.
- Worker `src/integrations/zoho`, 3 runs (`--maxWorkers=2`): 83 files and 820 tests passed each time (7 files skipped, as without the database flags).
- Whole worker suite: 304 files and 2597 tests passed.
- Reproduced deterministically: I copied the database and filled `LAX-ORI-PH-GAL-26-1000` to `-9999`. All four tests then failed with `Error: duplicate_stock_code` at line 57, the same as CI.
- Other affected tests:
  - shop-api `code-registry` service integration and routes, as `shop_app`: 42 passed.
  - `artwork-register-contracts`: 712 passed.
  - `packages/db` `migration-0415*` and `migrate-roles`: 78 passed, including the Postgres probe.
- `turbo typecheck` (37 tasks) and `turbo build` (37 tasks) passed for worker, shop-api and shop-admin.
- `biome check .`: no errors. `lint:layers`, `lint:deps`, `lint:datetime` and `lint:client-boundary` passed.
- `db:migrate`, then `db:roles` twice, then `verify-migration-pairs.mjs`: all passed.

### Suggested follow-up on main (not in #1693)

Make the fixture's code unique by construction instead of random.

- One way: give each call its own series, for example a collection code made from `randomUUID()` (letters only, up to 6) with a fixed number.
- Another way: `issue` the code through the register, which takes the series' advisory lock and uses highest + 1.

Either keeps the assertions unchanged. Until that lands, a repeat of this failure on any PR is the same flake.
