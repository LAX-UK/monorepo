# Review: PR #1707, mask open sealed lot prices in sales list previews (G1, release #1456)

Reviewed head `b55f9024` (one commit on base `c334af8f`). The reviewer then pushed one
documentation commit, `abdb6b47`, to the PR branch (see Nits).

## Summary

`SaleListReadService.listForPublicApi` now passes each preview lot through main's
`maskLotForPublicView(lot, viewer.role, viewer.staffRoles)` before `mapLotToSummary`
(`apps/api/src/services/sale-list-read.service.ts:128-130`). This is the same helper that lot
list, lot detail, sale catalogue and dashboard use. For non-staff it does two things:

- An `active` sealed lot shows `currentPrice = startingPrice`.
- The lot becomes a `PublicLotView`, so the reserve amount is gone.

Staff with `auction.manage` or `catalogue.write` get the lot as stored. Ended sealed lots and
non-sealed lots are unchanged. There is no new helper and no copy of release's
`maskSealedLotPriceForViewer`. The three new tests fail without the service change. A parity
ledger row was added.

Context: this is defence in depth, not a fix for a leak that is live today. On main (and on
release) the bid write path stores the starting price as `currentPrice` for an open sealed lot
(`packages/bidding-runtime/src/bid/place-bid-pipeline.ts:286-287`; release
`bid.service.ts:326`). The only other `currentPrice` writers set the starting price (start/reset)
or close the lot. Non-English auction types are also gated by `ENGLISH_ONLY_AUCTIONS`, which
defaults to true (`apps/api/src/env.ts:502-504`). So the PR body's "closes a sealed-bid price
leak" overstates the impact. It is still the right change, because it gives the sales list the
same single mask as every other read, and G1 asks for it.

## Findings

None blocking.

## Nits

1. **Ledger row had no PR reference.** In `docs/engineering/release-main-parity.md:32` the main
   column read "This PR (`fix/sale-list-sealed-price-mask`)", and the release column had no
   commit. Every other row cites `#NNN (sha)`. After merge, "This PR" would point nowhere.
   **Fixed on the PR branch** in `abdb6b47`: the row now reads `#1456 (d68d5e6b4)` |
   `#1707, sale-list-read.service.ts`. It was a mechanical, doc-only change. No script parses
   the ledger: `packages/db/src/scripts/normalise-release-lineage.ts` only links to it.
2. **The PR body overstates the impact** (see Summary). Consider rewording it to "aligns the
   sales list with the shared mask (latent on main: sealed `currentPrice` is stored as the
   starting price)" so the R9 risk entry is not read as a live leak that was closed.
3. **The tests build a state the write path never produces** (`active` sealed with
   `currentPrice` 750). That is fine as a guard against a future writer change. A one-line
   comment saying so would stop someone deleting the test as unrealistic.
4. **One staff case is not tested:** staff who can see the non-public catalogue but have no
   pricing capability. `viewerCanSeeNonPublicCatalog` is true for them, but
   `viewerCanSeeStaffLotPricing` is false, so they get masked previews of non-public lots. This
   matches lot detail and release. It is optional to pin down in a test.
5. **The plan document is not on main.** `docs/design/bid-production-cutover.md` exists only on
   `docs/bid-production-cutover` (PR #1702), so the PR body's path will not resolve until that
   lands.

## Checked and correct

- **Sales list (`GET /sales`)**: masked by this PR.
  - The anonymous cached payload is built only for `userId == null` with no `auction.manage`
    (`catalog-sale-read-http-application.service.ts:80-84`), so a staff payload cannot enter the
    public cache.
  - The mask runs after `withPublicLotResults` and `withInvoicedSalePrices`. `checkoutPricing` is
    emitted only for ended, sold lots (`mappers.ts:52-54`), so the hidden price cannot come back
    through checkout figures.
- **Reserve on the sales list**: `mapLotToSummary` never emitted `reservePrice`, before or after
  this PR. `PublicLotView`'s `hasReserve`/`reserveMet` are dropped by the summary mapper, so the
  response shape is unchanged.
- **Lot list and search** (`lot-public-api.ts:60`): `maskLotForPublicView`. The catalogue lot
  list maps that output (`catalog-lot-read-http-application.service.ts:160`).
- **Lot page**: the lot detail API masks it. The web JSON-LD `offers.price`
  (`apps/web/src/lib/seo/jsonld/lot.ts:42`) is fed from that masked read and uses
  `startingPrice` in catalogue-only mode.
- **Sale page catalogue** (`sale-read.ts:100,235`): `presentCatalogueRowForViewer`.
- **Dashboard and watchlist** (`user-dashboard-read.service.ts:110,136`,
  `user-dashboard-http-application.service.ts:165`): masked. Watchlist price sort uses
  `publicSortPrice`.
- **Websocket**: an active sealed `bid_placed` publishes the sealed-only message with no amount
  (`redis-notification.sender.ts:22-24`).
- **Sitemap and Event JSON-LD (#1697)**: no price or reserve fields.
- **Exports**: scoped to the subject or to staff (the audit's IDOR section agrees).
- **Staff**: the staff test (`cataloguer`) sees 750.
- **Closed sealed lots**: they show their real price, as on release (`isActiveSealedLot`) and as
  every other main read does (`status === "active"` in `lot-public-view.ts:51,92,101`).
- **One place**: there is no new helper and no copied predicate. The PR imports
  `maskLotForPublicView`, and `maskSealedLotPriceForViewer` does not exist on main.
- **The tests fail without the change**: with `sale-list-read.service.ts` reverted to the base,
  2 of the 3 new tests fail (the anonymous and client cases). The staff case passes either way,
  as expected.

## Overlap with `origin/review-notes-audit-bid-journey:audit.md`

- **P2-5** (the sealed "outbid" notice reveals the rival's amount) is a price leak to non-staff
  through notifications and email. It is **not covered** by this PR and is still present on main:
  - `bid-critical-notification.stager.ts:71` passes `currentBid: params.created.amount`.
  - `place-bid-pipeline.ts:285` still marks the most recent sealed bid as winning.

  It is latent behind `ENGLISH_ONLY_AUCTIONS=true` and outside G1's scope, but it must be fixed
  before sealed auctions are enabled. Fix: for sealed lots, skip `markWinningBid` and outbid
  notices, and never put an amount in a sealed-lot notice.
- **P2-4** (sealed winner invoiced at the starting price): a correctness issue, not a leak. Not
  covered and not in scope.
- **P2-6** (buyer and seller account ids on public reads): an identity leak, not a price leak.
  Not covered and not in scope.
- **"Reserve: masked on every REST read"**: still true. The sales list never carried the reserve.

## Commands run

```
git fetch origin main pull/1707/head:pr1707 review-notes-audit-bid-journey release docs/bid-production-cutover
pnpm install --frozen-lockfile --prefer-offline
pnpm turbo run build --filter=@auction/api^...
# apps/api
npx vitest run src/services/sale-list-read.service.test.ts src/lib/lot-public-view.test.ts --maxWorkers=2   # 19 passed
# base service restored, PR tests kept:
npx vitest run src/services/sale-list-read.service.test.ts --maxWorkers=2   # 2 failed, 11 passed (expected)
npx vitest run --maxWorkers=2       # 738 files passed, 51 skipped; 7767 tests passed, 323 skipped
pnpm run lint                       # biome + route DIP checks: ok
pnpm run typecheck                  # clean
# repo root
pnpm run lint:layers / lint:deps / lint:admin-capability-drift / lint:datetime / lint:client-copy   # all exit 0
git diff --check c334af8f pr1707    # clean
```

Verdict: SHIP
