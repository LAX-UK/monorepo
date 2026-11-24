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
