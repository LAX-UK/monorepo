# PR 1730 notes

## CI fix

`static-checks` failed typecheck: `bid.proxy-rules.integration.test.ts` (added in #1718) builds a
`BidService` without the `lotEndedSellerNotice` option this PR makes required.

- Merged `origin/main` into the branch.
- The test now passes `NO_LOT_ENDED_SELLER_NOTICE` from `@auction/bidding-runtime`, as the other bid integration tests already do.
- `tsc --noEmit` for `apps/api` is clean. The bid proxy-rules, organisation-limit, concurrency and eligibility integration suites and `bid.service.test.ts` pass against local Postgres (`--maxWorkers=2`).
