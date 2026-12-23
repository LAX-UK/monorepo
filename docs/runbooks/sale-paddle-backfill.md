# Sale paddle backfill

Every bidder now gets a paddle number in a sale when a registration is approved, when the desk
checks them in, or when they first commit to bidding. Bidders who joined an open sale before that
have none, so the public bid history reads "Bidder" for their past bids. This job gives them their
paddles. Once they hold one, the history shows "Paddle ••47" for their earlier bids too (history
reads paddles at read time, so nothing else needs to run).

## What it does

`apps/api/scripts/backfill-sale-paddles.ts`, run as `backfill:sale-paddles` in `@auction/api`.

It looks at scheduled and active sales that take LAX bids. Closed, cancelled and draft sales, and
sales run on ATG, are left alone. In each sale, in this order:

1. **Approved registrations with no paddle** (requested or desk), by decision time, then request
   time, then id.
2. **Bidders with commitments who need no registration** and have no row: a bid or maximum, a live
   absentee booking or a live telephone request. They get an automatic approved row with a paddle,
   by their first commitment, then account. This is the same rule and the same code a first bid
   uses, so buyer agents and every bidder in an in-room-only sale are skipped (they must register).

Nothing else is touched: no limit, no check-in, no bidder email. Numbers come from the same
allocator as every other paddle, so the preferred number is honoured when free and a number is
never reused in a sale. The order is fixed, so the same data always gives the same numbers.

Each paddle is its own short transaction, and none waits for the sale's paddle lock, so it is safe
to run while a sale is live. If staff or a bid hold the lock the job retries a few times, then
leaves that row and reports it as `sale_busy`; run it again to finish. A second run gives nothing
that is already given. Each paddle writes a `sale_registration.paddle_assigned` event with
`trigger = backfill`, and counts in `paddle_assignment_total{trigger="backfill"}`.

## The database role

The job needs the Bid API's database role (`api_app`). The worker role has no grants on the paddle
ledger by design, and the script refuses to start as `worker_app`. The workflow below loads the
API role's address, never the worker's or the owner's.

## Run it on test

1. Actions, **Sale paddle backfill (test)**, mode `dry-run` (the default). Optionally give one
   sale id.
2. Read the report. For each sale it prints two lines:

   ```
   <sale id>  <status>  <title>
     approved registrations: found 12, would assign 12, skipped none, failed 0
     bidders with commitments: found 40, would assign 37, skipped registration_required=3, failed 0
   ```

   `found` is how many are listed, `would assign` how many get a paddle, `skipped` says why not
   (for example `registration_required`, `not_a_member`, `sale_busy`, `changed`), and `failed` counts
   errors, which are also logged. A sale that is left alone prints `left alone:` with the reason.
   The totals and a single summary log line follow.
3. When the counts look right, run again with mode `apply`. The report has the same shape with
   `assigned` in place of `would assign`. The job exits with an error if anything failed.
4. Run `apply` once more: nothing new is assigned.

Locally, with the API role's address:

```
DATABASE_URL=<api role address> pnpm --filter @auction/api backfill:sale-paddles
DATABASE_URL=<api role address> pnpm --filter @auction/api backfill:sale-paddles -- --apply --sale <sale id>
```

## Check it worked

- Open a lot with past bids from a sale that was in scope. `GET /lots/:id/bid-history` returns a
  `paddleEnding` for each bid whose bidder now holds a paddle, and the lot page shows "Paddle ••NN".
- In LAX Admin, the sale's Registrations tab lists the new automatic rows under the Online bidders
  filter, and approved registrations now show their paddle.
- Buyer agents and bidders with a pending, rejected or withdrawn registration still read "Bidder".

## Production

Production runs only on an explicit, separate decision, after the test run was checked and with
the owner's go-ahead. It is never part of a deploy or a migration. Use the same command with the
production API role's address, dry run first, and compare its report with test's before applying.
