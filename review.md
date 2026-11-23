Verdict: FIX FIRST

# Review of PR #1581: Seed Zoho sandbox test data on TEST and disable Move when there are no locations

Reviewed head `8add1c3b` against `main` (`5af55edf`). Independent review; the PR branch was not changed.

## Blocking

### 1. The seeded test consignor has no agreement, so "Offer at auction" is blocked for every sandbox original

- `apps/shop-api/src/infrastructure/seed/zoho-sandbox-test-seed.ts:216-260`: the seed creates the client party "Test consignor (Zoho sandbox)" and sets it as the consignor of each sandbox original. It adds no consignor agreement.
- `packages/artwork-register-contracts/src/consignor-agreement.ts:320-334` (`checkMoveAgreement`): for `lax_bid` (the only place in `BLOCKING_PLACES`, line 49), a client consignor with no agreement covering the place returns `blocked / not_covered`. A work with no consignor returns `checkbox_fallback` until `CONSIGNOR_CHECKBOX_FALLBACK_LAST_DAY` (2027-01-31), which means the move goes ahead once the checkbox is ticked.
- `apps/shop-api/src/application/admin/original-move.service.ts:184,247` and `move-agreement.service.ts:86-92` apply this to "Offer at auction…".

I checked this against the real functions for 2026-11-22:

```
lax_bid  no consignor: checkbox_fallback | test consignor, no agreement: blocked (not_covered)
lax_art  no consignor: allowed           | test consignor, no agreement: allowed
```

So the seed makes TEST worse than having no seed. Before it, staff can offer a sandbox original at auction by ticking the checkbox. After it, they get "No agreement covers LAX Bid for this work's consignor. Add one on the client's page first." The runbook table (`docs/runbooks/demo-seed.md:182`) says the test consignor fixes "No consignor is set for this work". That message comes from the auction move dialog (`apps/shop-admin/src/lib/move-agreement-line.ts:54-60`), and the seed swaps it for a hard block.

"Offer on lax.art" and the location "Move…" still complete. lax.art never blocks, and stock-location moves do not read agreements. The lax.art dialog does now warn "No agreement covers lax.art for Test consignor (Zoho sandbox)".

**Fix:** have the seed also add one current agreement for the test consignor through `IConsignorAgreementStore.addAgreement`. It should cover `lax_bid`, `lax_art` and `private_sale`, with `startsOn` on or before the run day, no `endsOn` and no lowest price. Add it only when `listAgreements(partyId)` has no current version, so the seed stays idempotent and keeps staff edits. Then extend `zoho-sandbox-test-seed.integration.test.ts` to assert `MoveAgreementService.read(id, "lax_bid")` gives `in_force` / `allowed` for a seeded original. Either fix the runbook row or reword it to match.

## Non-blocking

2. `zoho-sandbox-test-seed.ts:131-171`: artists are looked up by Zoho code or slug, never by their fixed `artistId`. Suppose staff change both the slug and the code of a seeded test artist. The next run finds no holder and inserts `shopArtist` with the same fixed id. That raises a primary-key violation and rolls back the whole seed. If staff change only the slug, the skip message says the code is "held by the artist <new slug>", which is misleading. Check `shopArtist.id = artist.artistId` first. This is an unlikely edge case on TEST.
3. `zoho-sandbox-test-seed.ts:162`: the test artists are not archived, so they show on the TEST lax.art `/artists` listing like any other artist. They are not placed in the `featured_artists` home slot, and the seed writes no portrait, SEO text or artworks. This is acceptable for TEST, and "Offer on lax.art" needs them active. The runbook could say they appear in the TEST artist list.
4. `apps/shop-admin/src/components/stock-location/location-panel.client.test.tsx:259`: the comment "Enter in the note submits the form" is wrong, because the note is a `<textarea>` and Enter adds a newline. The `fireEvent.submit` check still covers the guard that matters (`staff-form-dialog.tsx:72`).
5. `move-artworks-dialog.client.tsx:70` repeats the `nowhere` guard that `StaffFormDialog` already applies (`staff-form-dialog.tsx:72`). This does no harm.

## Checked and fine

- **Production guard:** `assertSeedTarget` (`packages/db/src/seed/shared/seed-target-guard.ts:95-128`) runs before the transaction. It refuses `NODE_ENV`/`APP_ENV` production or prod, and any host matching `/prod/i`. It also needs the `demo_seed_target` mark, which no seed writes. The guard test (`seed-scripts-guard.test.ts`) covers unmarked, production-env and wiring cases. The integration test covers a prod host. There is no override flag.
- **Idempotency:** everything runs in one transaction. Parties use fixed ids with `onConflictDoNothing`. Locations are matched by name, ignoring case, including retired ones, and a retired location stays retired. A consignor is set only when there is none, with `expectedCurrentId: null`. The integration test checks that a second run creates nothing.
- **Artists:** "Ada Rowe (test)" AR, "Ben Ilsley (test)" BI and "Cleo Marsh (test)" CM. The names are invented and clearly marked test. There is no portrait or personal data, and the bio says "Not a real person". `findByZohoArtistCode` resolves each one (integration test).
- **Locations:** names and notes only, through `IStockLocationStore.addLocation`. This matches the `artwork_location` model, which has no types.
- **Consignor:** a `gallery` party, accepted by `lockClient` (any kind except `lax`). Prints are skipped. A consignor set by staff is kept.
- **Wiring:** the package script is `seed:zoho-sandbox-test`. The Worker task (test) gets option `zoho-sandbox-test` and also runs inside `demo-full`, with `APP_ENV: test` and the owner `DATABASE_URL` like the Shop demo seed. `seed-art-demo.sh` gets a `zoho` step and `--skip zoho`, and its help range moves to line 26. The runbook guard list is updated. No other seed is changed.
- **Move dialog:** with no active location, "Move artwork" is natively disabled (`staff-form-dialog.tsx:53-60`), form submit is refused, and the "No locations to move to" notice and the disabled combobox stay. Cancel stays enabled. Other `StaffFormDialog` callers are unaffected (`submitDisabled` defaults to `false`). Tests cover both the disabled case and the enabled case.

## Verification (local, PR head)

Throwaway Postgres 16 on port 55432, migrated, role grants applied.

| Check | Result |
| --- | --- |
| shop-api `vitest run --maxWorkers=2` (with integration DB) | 349 files, 3769 tests passed |
| shop-admin `vitest run --maxWorkers=2` | 181 files, 1980 tests passed |
| shop-api lint / tsc | pass / pass |
| shop-admin lint / tsc | pass / pass |

The first shop-admin test and tsc run failed only because the workspace packages it depends on (`@auction/identity-rp`, `@auction/ui`) had not been built. After `turbo build --filter=@auction/shop-admin^...` both passed. This was not caused by the PR.

## Fixes after review

Fixed on `zoho-sandbox-test-data` in `1ff7b2d3` (after merging `origin/main` in `82b97fa`).

| Finding | Change |
| --- | --- |
| 1 (blocking): test consignor has no agreement, so "Offer at auction" is blocked | The seed now adds one agreement for "Test consignor (Zoho sandbox)" through `IConsignorAgreementStore.addAgreement`. It covers `lax_bid`, `lax_art` and `private_sale`, starts on the run day (London), has no end, no lowest price and no commission, and has a test note. It is added only while `listAgreements` has no current version, so a second run adds nothing and an agreement staff replaced is kept. If the current one does not cover LAX Bid today, the seed reports it under `skipped`. Its `signedFileKey` follows the `private/consignor-agreements/<party>/` layout but no file is stored there, so "Download" has nothing to fetch. The runbook says so. The result has a new `agreementId`. The integration test checks for one current agreement written once, and that `MoveAgreementService.read(id, "lax_bid" \| "lax_art")` returns `in_force` / `allowed` and `assertAllowed` passes without the checkbox. |
| 1: runbook row | `docs/runbooks/demo-seed.md` now has a "Test agreement" row that unblocks "Offer at auction" and the lax.art warning. The consignor row is reworded to name the checkbox fallback. The keeps-staff-work paragraph covers the agreement. |
| 2: artists not looked up by fixed id | `seedArtist` now looks up `shopArtist.id = artistId` along with code and slug. If the seeded row exists with a changed slug or code, it is left as staff set it and reported correctly. It is never inserted again. A new integration test covers a changed slug and code: no primary-key error, the right skip message, and the row is restored afterwards. |
| 3: test artists show in the TEST artist list | Runbook only. The artists row now says they are active and appear in the TEST lax.art artist list. |
| 4: wrong "Enter in the note" comment | Comment fixed: a submit of the form, not only a click, is refused. |
| 5: duplicate `nowhere` guard | Kept as a harmless extra guard. No change. |

### Verification (local, throwaway Postgres 16 on 55432)

- shop-admin `vitest run --maxWorkers=2`: 181 files, 1980 tests passed.
- shop-api `vitest run --maxWorkers=2`: 3768 of 3770 passed. The 2 failures are in `demo-shop-states-seed.integration.test.ts`, which depends on the state of the `quiet-orchard` original that other integration tests share in a single database. This PR does not cause them: the merge from `main` changed no shop-api source, and the file passes 6/6 on a fresh database, both on its own and run right after the Zoho sandbox seed tests. CI runs shop-api sharded, with one database per shard.
- Zoho sandbox seed integration tests: 3/3 passed.
- shop-api and shop-admin lint (biome) and tsc: pass.

## Final recheck

Verdict: FIX FIRST

Rechecked PR head `1ff7b2d3` against `origin/main` `aece38ae` on 2026-11-22. The PR branch was not
changed.

### Remaining finding (blocking)

- **R1. The PR no longer merges with `main`, and the Move fix depends on a file `main` deleted.**
  `apps/shop-admin/src/components/staff-form-dialog.tsx` (PR adds `submitDisabled` at `:18`, `:30-34`,
  `:59`, `:72`) and `apps/shop-admin/src/components/stock-location/move-artworks-dialog.client.tsx:114`.
  - #1582 (`ed730a99`, on `main` since this PR last merged `main`) deleted the local
    `staff-form-dialog.tsx` and moved all 16 dialogs, including `MoveArtworksDialog`, to the kit
    `StaffFormDialog` from `@auction/staff-ui` (`packages/staff-ui/src/panels/staff-form-dialog.tsx`).
  - `git merge-tree origin/main pr1581` reports `CONFLICT (modify/delete)` on `staff-form-dialog.tsx`.
  - `move-artworks-dialog.client.tsx` auto-merges to import the kit `StaffFormDialog` and still pass
    `submitDisabled={nowhere}`. The kit's `StaffFormDialogProps` has no `submitDisabled`, so the
    merged tree fails `tsc`, and if the prop were dropped "Move artwork" would no longer be disabled
    with no locations (the decided behaviour), apart from the `if (nowhere) return` guard in `submit`.
  - **Fix:** merge `origin/main`, keep the deletion of the local fork, and add `submitDisabled` to the
    kit `StaffFormDialog` instead: `disabled={submitDisabled}` on the submit `StaffButton`, and
    `if (!pending && !submitDisabled) onSubmit()` in the form's `onSubmit`, with the JSDoc. Add a kit
    test in `packages/staff-ui` for both (button disabled; a form submit is refused), and re-run the
    `location-panel.client.test.tsx` cases, which should pass unchanged.

### Earlier findings

- **1 (blocking, no agreement): fixed.** `zoho-sandbox-test-seed.ts:266-300` adds one current
  agreement for the test consignor through `addAgreement` (places `CONSIGNMENT_PLACES`, i.e. `lax_bid`,
  `lax_art`, `private_sale`; starts on the London run day; no end, lowest price or commission; a test
  note), only while `listAgreements` has no current version. If a current one does not cover LAX Bid
  today, it is reported under `skipped`. The integration test checks one agreement written once, and
  that `MoveAgreementService.read(id, "lax_bid" | "lax_art")` gives `in_force` / `allowed` and
  `assertAllowed` passes with no checkbox. "Offer at auction" therefore works for seeded originals.
- **Runbook:** `docs/runbooks/demo-seed.md` has the "Test agreement" row, the reworded consignor row,
  and says the agreement has no stored file.
- **2 (lookup by fixed id): fixed.** `seedArtist` (`:150-215`) matches `shopArtist.id = artistId`
  first and never inserts the seeded row twice; the skip messages are now right. A new integration test
  covers a changed slug and code.
- **3, 4: fixed** (runbook line; test comment). **5:** kept as a harmless extra guard.

### Decided rules

- Consignor agreement so Offer at auction works: **holds.**
- Move disabled with no locations: **holds on the PR head, but not once `main` is merged** (R1).
- Production guard, idempotency in one transaction, and staff edits kept: still hold.

### New defects (non-blocking)

- `zoho-sandbox-test-seed.ts:269-271`: only `status === "current"` counts. If staff retire the test
  agreement on purpose, the next run adds a new one. That runs against "keeps staff work" in the
  runbook. Either skip when any agreement exists for the test consignor, or say in the runbook that a
  retired test agreement is replaced on the next run.

### Commands run (PR head, throwaway Postgres 16 on 55432, migrated, role grants applied)

| Command | Result |
| --- | --- |
| shop-api `vitest run --maxWorkers=2 src/infrastructure/seed/` | pass: 16 files, 86 tests (Zoho sandbox seed included) |
| shop-api `vitest run --maxWorkers=2` (full, integration DB) | 3768 of 3770; the 2 failures are `demo-shop-states-seed.integration.test.ts`, the same shared-database ordering issue noted in "Fixes after review". The file passes in the seed-folder run on the same database. Not caused by this PR. |
| shop-admin `vitest run --maxWorkers=2 src/components/stock-location` | pass: 2 files, 31 tests |
| shop-admin `tsc --noEmit`, `biome check` | pass (PR head) |
| `git merge-tree --write-tree origin/main pr1581` | **conflict** on `staff-form-dialog.tsx` (R1) |

## Fixes after final recheck

Commits on `zoho-sandbox-test-data`: `c49094be` (merge of `origin/main` `aece38ae`), `bd665df1` (fixes).

- **R1 (blocking): the PR no longer merged with `main`; Move depended on the deleted local `staff-form-dialog.tsx`** → `c49094be`, `bd665df1`.
  - `c49094be` merges `origin/main` and keeps #1582's deletion of `apps/shop-admin/src/components/staff-form-dialog.tsx` (the modify/delete conflict is resolved as a delete). `move-artworks-dialog.client.tsx` now uses the kit `StaffFormDialog` from `@auction/staff-ui` and still passes `submitDisabled={nowhere}`.
  - `bd665df1` adds `submitDisabled?: boolean` (default `false`, with JSDoc) to the kit `packages/staff-ui/src/panels/staff-form-dialog.tsx`: `disabled={submitDisabled}` on the submit `StaffButton`, and the form's `onSubmit` runs only `if (!pending && !submitDisabled)`. New kit test in `staff-form-dialog.test.tsx`: the submit button is disabled, and neither a click nor a form submit (Enter in a field) calls `onSubmit`. So "Move artwork" stays disabled with no locations once `main` is merged.
- **New defect (non-blocking): a test agreement staff retired was replaced on the next run** → `bd665df1`. `zoho-sandbox-test-seed.ts` adds the agreement only while the test consignor has **no agreement at all**. If every agreement is retired, the run adds nothing and reports `agreement: the test consignor has no current agreement (staff retired it); left as staff set it` under `skipped`. `docs/runbooks/demo-seed.md` says a retired or replaced one is kept. New integration test "keeps a test agreement staff retired instead of adding a new one": it retires the seeded agreement, re-runs the seed, checks nothing is added and the skip message, then restores the shared row (agreements are append-only, so the restore runs with `session_replication_role = replica` for that one statement in the test).
- Unchanged and still holding: production guard, idempotency in one transaction, staff edits kept, consignor agreement so "Offer at auction" works, test-only data.

### Commands run (merged tree, throwaway Postgres 16 on 55432, migrated, `db:roles` applied)

| Command | Result |
| --- | --- |
| `git merge-tree` / merge of `origin/main` | resolved (delete kept) |
| shop-api `vitest run --maxWorkers=2` (full, integration DB) | 3769 of 3771; the 2 failures are `demo-shop-states-seed.integration.test.ts`, the shared-database ordering issue already noted. On a fresh database the seed folder passes: 16 files, 87 tests (Zoho sandbox seed, new retired-agreement test included, and a second run of it). |
| shop-admin `vitest run --maxWorkers=2` (full) | 181 files, 1980 tests pass |
| shop-admin `vitest run src/components/stock-location` | 2 files, 31 tests pass |
| staff-ui `vitest run` | 88 files, 726 tests pass |
| shop-admin, shop-api `tsc --noEmit`; shop-admin, shop-api `biome check`; staff-ui `tsc --noEmit` | pass |

## Final recheck

Verdict: SHIP

Rechecked PR head `bd665df1` (`zoho-sandbox-test-data`) against `origin/main` `48eee113` on 2026-11-23. The PR branch was not changed. I read every finding and fix above and checked each one against the code and a fresh database.

### Blocking findings: all fixed

- **1. No agreement, so "Offer at auction" was blocked: fixed.**
  - `zoho-sandbox-test-seed.ts` adds one agreement for "Test consignor (Zoho sandbox)" through `IConsignorAgreementStore.addAgreement`. It covers `CONSIGNMENT_PLACES` (`lax_bid`, `lax_art`, `private_sale`), starts on the London run day, and has no end, lowest price or commission. It is added only while the consignor has no agreement at all.
  - The integration test asserts `MoveAgreementService.read(id, "lax_bid" | "lax_art")` returns `in_force` / `allowed`, and that `assertAllowed({ consignorAgreed: false })` does not throw.
- **R1. The PR did not merge with `main`, and the Move fix depended on the deleted local dialog: fixed.**
  - `c49094be` keeps #1582's deletion. `bd665df1` adds `submitDisabled` to the kit `packages/staff-ui/src/panels/staff-form-dialog.tsx`: `disabled={submitDisabled}` on the submit button, and the form's `onSubmit` is guarded with `!pending && !submitDisabled`, with JSDoc.
  - The kit test `staff-form-dialog.test.tsx` checks that neither a click nor a form submit (Enter) calls `onSubmit` (3/3 pass).
  - `move-artworks-dialog.client.tsx` passes `submitDisabled={nowhere}` and also guards `submit`.
  - `git merge-tree --write-tree origin/main HEAD` is **clean** against today's `main` (`48eee113`). None of the 27 files changed on `main` since `aece38ae` touches the PR's files.
- The non-blocking findings (2: lookup by fixed id; 3: runbook line; 4: test comment; the retired-agreement rule) are fixed. Finding 5 was kept on purpose, which is harmless.

### Decided rules, verified

- **Test-only, never production.**
  - `seedZohoSandboxTestFixtures` calls `assertSeedTarget` before the transaction. It refuses `NODE_ENV` / `APP_ENV` production, any host matching `/prod/`, and any database without the `demo_seed_target` mark. No seed writes the mark, and there is no override.
  - It never calls Zoho.
  - It is wired only to the TEST `worker-task-test.yml` job (option `zoho-sandbox-test`, also inside `demo-full`, `APP_ENV: test`) and to `seed-art-demo.sh` (the TEST cluster, step `zoho`).
  - I checked this myself on a throwaway database: with no mark the seed throws; with `appEnv: "production"` it throws `/production/`; only after marking the database `test` does it write.
- **Idempotent.**
  - Everything runs in one transaction.
  - Artists and parties have fixed ids, and the artist is matched by id first.
  - Locations are matched by name ignoring case, and a retired location stays retired.
  - The consignor is set only while there is none (`expectedCurrentId: null`).
  - The agreement is added only while the consignor has none.
  - A second run created nothing (`created: []`) in the integration test and in my own run.
- **End to end for the Zoho sandbox originals.** I ran an ad-hoc integration check, not committed, on a fresh migrated database with role grants applied. It used two sandbox originals the Zoho sync would bring in (`LAX-ORI-BI-PC-26-0001`, `LAX-ORI-CM-PC-26-0002`):
  - **Offer on lax.art:** `findByZohoArtistCode("BI" | "CM")` finds the active test artist (`archived: false`). The `lax_art` agreement read is `allowed` and `assertAllowed` passes with no checkbox.
  - **Offer at auction:** the `lax_bid` read is `allowed` (in force) and `assertAllowed` passes with no checkbox. Both originals got the test consignor (`consigned` lists both, `skipped: []`).
  - **Move:** `DrizzleStockLocationStore.moveArtworks` moved both originals to "Storeroom" (`fromLocationId: null`), then to "Gallery floor" (from the Storeroom id). Both moves returned `ok: true` with nothing `notFound`.
  - With no active location, "Move artwork" is disabled and a form submit is refused (kit test plus `location-panel.client.test.tsx`).
- **Staff work kept.** A consignor staff set is kept, as is a retired location and a retired or replaced agreement. A seeded artist whose slug or code staff changed is left alone and reported, not inserted twice. Integration tests cover each of these.

### Remaining findings

None blocking. One note, not a defect: the test agreement's `signedFileKey` names no stored file, so "Download" on it has nothing to fetch. The runbook says so.

### Commands run (PR head `bd665df1`, fresh throwaway Postgres 16 on 55432, `db:migrate`, `db:roles`)

| Command | Result |
| --- | --- |
| shop-api `vitest run --maxWorkers=2` (full, integration DB) | **349 files, 3771 tests pass.** This includes `zoho-sandbox-test-seed.integration.test.ts` (4), `seed-scripts-guard.test.ts` (40), and `demo-shop-states-seed.integration.test.ts` (6/6, which also passes on a fresh database). |
| shop-admin `vitest run --maxWorkers=2` (full) | 181 files, 1980 tests pass |
| staff-ui `vitest run src/panels/staff-form-dialog.test.tsx` | 3 pass |
| shop-api, shop-admin `tsc --noEmit`; `biome check` | pass |
| Ad-hoc end-to-end check above (not committed) | pass |
| `git merge-tree --write-tree origin/main HEAD` (`48eee113`) | clean |
