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
