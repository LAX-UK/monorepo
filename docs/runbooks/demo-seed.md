# Demo seed on test

The full demo seed (GAP-31) writes invented people, sales, Shop orders and one item in each staff
queue. It runs from the **Worker task (test)** workflow, task `demo-full`, and is safe to run again:
every staff queue item is written once and never changed, so work staff do on it is kept. A row
that has been deleted is written again on the next run (staff cannot delete these rows in the app).

## Where it may run

The seeds refuse a database unless both are true:

1. The address and environment do not look like production (`APP_ENV`/`NODE_ENV` is not
   `production`/`prod`, and the host name does not contain `prod`).
2. The database itself carries the demo seed mark: one row in `demo_seed_target` (migration 0398)
   that names this database. Production never has a row. A copy restored under another name is
   refused, because its row names the database it was written in.

Every seed that writes accounts, passwords or staff grants checks the mark before it writes
anything, through one guard (`packages/db/src/seed/shared/seed-target-guard.ts`): the dev seed
(`db:seed:dev`, also run by `terraform-test-up` on an empty test database), `db:seed:demo-full`,
`db:seed:demo-topup`, `db:seed:check-accounts`, the Shop `seed:demo-full` (which also fills
the Shop staff queues and the dispatched, returned and reserved states), `seed:acceptance-portal`,
`seed:acceptance-staff-operations`, `seed:local-admin-staff` and `seed:zoho-sandbox-test`, and the staff queue seeders. None of them has an override flag.

No seed writes the mark itself, and an address alone never counts: a loopback address can be a
tunnel or port-forward to a remote database. An unmarked database is refused, whatever its address.

### Seeded passwords and staff two-factor

- **Hermetic** (marked `local`, at a loopback address or the Compose `postgres`/`db` service, with
  no `APP_ENV=test`/`production`): seeded sign-ins use the local password (`LOCAL_SEED_PASSWORD`)
  and the dev seed makes staff two-factor optional.
- **Anything else** (including test, and a test database reached through a tunnel): the seeds need
  the `SEED_ACCOUNT_PASSWORD` secret (at least 16 characters, not the local password) for every
  sign-in they create, and the dev seed leaves the staff two-factor policy as it is.

The seed functions take the password from their caller; none of them defaults to the local
password.

### Reset the seeded passwords on test

Accounts seeded on test before `SEED_ACCOUNT_PASSWORD` existed still accept the local password,
which is written in this public repository (it signs in the seeded buyers and `admin@lax.bid`, a
full Bid administrator). The reset sets every seeded account that exists to the secret's value and
ends its sign-ins the way a password reset does: identity sessions, refresh tokens, and the sessions
in Bid, LAX Account and LAX Admin (a back-channel logout is queued to each app and delivered by the
identity worker). The list of accounts comes from the seed definitions (the legacy demo
seed, the demo top-up and demo-full people, the check accounts), so it follows the seeds. It refuses
production, an unmarked database and a local database, and prints counts only, never the value.

Owner steps, in order:

1. Create a strong value (at least 16 characters, not the local one) in the password manager and
   add it as `SEED_ACCOUNT_PASSWORD` in GitHub › Settings › Environments › `test`.
2. Run **Worker task (test)** with `reset-seeded-passwords-dry-run` and check the counts (accounts
   found, passwords to update, sessions to end). The last line counts what a password change does
   not remove and an attacker could have added with the public password: passkeys, two-step
   setups, linked Google or Apple accounts and staff access markers. Staff markers of the seeded
   staff are expected; passkeys, two-step setups and linked accounts on seeded accounts are not,
   so review any that show. Then run it with `reset-seeded-passwords`.
3. Turn on **Staff two-step required** in Bid admin › Settings › Security.
4. Save the new password in the browser's password manager, replacing the old one.
5. `check-accounts` and `demo-full` now work on test with the same value.

Run it again after any later seed that creates accounts under a different password; it is
idempotent.

## Mark the test database (once)

After migration 0398 is applied on test, an operator connects with the **owner** address of the test
database (never production) and runs the same script CI uses:

```sh
DATABASE_URL=<test owner address> pnpm --filter @auction/db db:seed:mark-demo-target test <operator name>
```

The script applies the production address checks and leaves an existing mark alone. Check it with
`select * from demo_seed_target;`.

Last resort only, if the script cannot be run: connect as the owner and insert the row by hand. This
skips the address checks, so confirm the address is the test database first.

```sql
insert into demo_seed_target (environment, database_name, marked_by)
values ('test', current_database(), '<operator name>');
```

### How each environment gets its mark

- **Local**: `pnpm db:seed` (`db:seed:local`) runs `mark-demo-target local` and then the dev seed;
  `pnpm db:seed:docker` does the same in Compose. `local` is written only at a local address with
  no `APP_ENV=test`/`production`, and only on a database with no users yet. A local database that
  already has users and no mark (one seeded before the mark existed) is refused; if it is yours, mark
  it once with
  `pnpm --filter @auction/db db:seed:mark-demo-target local <your name> --existing-local-database`.
- **CI** (throwaway `localhost` databases in `e2e-pr`, `art-e2e-pr`, `account-e2e-pr`,
  `e2e-stabilization`, `visual-baselines` and the identity preflight): the workflows run
  `db:seed:local` after `db:migrate`, so the fresh database is marked `local` before any seed. Any
  new workflow that seeds a fresh database must do the same; the guard itself is never relaxed.
- **Test** (the shared test database, seeded by **Worker task (test)**): the mark is not added by
  the workflow. The infrastructure owner applies migration 0398 with the test infra apply and then
  marks the database once as above (`'test'`, owner address). Until then the `demo-full` task is
  refused. The Shop seed reads the same mark (`shop_app` has SELECT only), so one mark covers both.

If 0398 is rolled back the mark goes with it; insert it again after the migration is reapplied.

## Live keys outside production

The API, Shop API and worker accept live Stripe keys, and the worker acts on a production Zoho CRM
org, only when `APP_ENV` is exactly `production`. Every other value, and no value, is treated as
"not production": every Stripe key must be a test key (`sk_test_`, `pk_test_`, `rk_test_`), the Shop
Connect platform must be `bid_sandbox`, and any live or canary Zoho CRM mode (and, outside production,
live artwork sync or quality-check reads) needs `ZOHO_CRM_EXPECTED_ORG_TYPE=sandbox`. The rule fails
closed on purpose: a deployed test host with `APP_ENV` unset or mis-set refuses to start with live
keys instead of passing for production. The Shop API also refuses an `APP_ENV` that is set but is
not `production`, `test` or `development` (the API and worker already did). Production must
therefore set `APP_ENV=production` on the API, Shop API and worker.

## What staff see after a run

| Screen | Item |
| --- | --- |
| Purchase problems, Open; Work inbox | A buyer reports a paid lot has not arrived |
| Work inbox, Finance: unapplied money | A bank transfer in a Stripe balance with no invoice |
| Disputes, Needs allocation | A dispute on a "Pay several" charge with two candidate invoices |
| Data requests, Open | A "Download my data" request running late (all deadline alerts already raised) |
| Collection desk (choose "LAX Demo Collection Point", Upcoming) | A visit staff booked for a paid, released lot |
| Lot fulfilment; Work inbox | Two paid lots awaiting release, one ready for collection |
| Submissions, awaiting review; Work inbox | A complete consignment nobody has looked at |
| Private sales, Active | A deal at the offer stage, converted from an enquiry |
| LAX Admin: Fulfilment, "To fulfil" | The paid demo print orders not dispatched |
| LAX Admin: "Failed refunds", `/orders?refund=failed` | A goodwill part refund that cannot be sent, and the cancellation refund of the returned order (£280.00 on the seeded data) (the demo orders have no Stripe payment, so a retry fails again without calling Stripe) |
| LAX Admin: Disputes | An open dispute on a demo print order, a different order from the refund; it has no Stripe payment, so there is no "Open in Stripe" link |
| LAX Admin: Orders, Fulfilment (in transit) | The demo order of "Harbour at Dusk" (artist's proof), order key `seed:edition-order:harbour-at-dusk-artists-proof`, dispatched with carrier "Demo Carrier" and tracking number `DEMO-TRACK-0001`. Its print was confirmed at packing through the packing service, so its print history shows "pack confirmed" by `seed:demo-shop-states` and the certificate the run calls for is recorded, as for staff |
| LAX Admin: Orders (order page, returns) | The demo order of "Shoreline Estate" (`seed:edition-order:shoreline-estate`), packed and dispatched the same way, delivered, then cancelled after possession: a return received back on sale, and a cancellation refund recorded as failed (no Stripe payment exists, so it can never be sent) |
| LAX Admin: Original sales (reserved) | "Quiet Orchard" (lax.art original) reserved for an invented buyer ("Demo Original Buyer") at £1,450.00, with no expiry and no invoice. lax.art has no reserved state: the original still shows there as for sale at £1,450. The reservation is visible in LAX Admin only |

The two orders are chosen by their fixed order keys, never by position, so they are always
different orders from the goodwill refund and the dispute of the Shop staff queues.

### Coverage of the GAP-31 states

| State | Seeded? | By |
| --- | --- | --- |
| Purchase problem (staff queue) | Yes | Bid seed, `packages/db/src/seed/demo/queues/purchase-problem.seeder.ts` |
| Unapplied money (staff queue) | Yes | Bid seed, `packages/db/src/seed/demo/queues/unapplied-money.seeder.ts` |
| Data request (staff queue) | Yes | Bid seed, `packages/db/src/seed/demo/queues/data-request.seeder.ts` (goes overdue, see below) |
| Shop order dispatched | Yes | Shop seed, `demo-shop-states-seed.ts` |
| Shop order returned | Yes, received back on sale | Shop seed, `demo-shop-states-seed.ts` |
| Reserved lax.art original | Yes, in LAX Admin | Shop seed, `demo-shop-states-seed.ts`; not shown as reserved on lax.art (no such state exists) |
| A paid or invoiced original, a sent refund, Stripe links | No | Needs real Stripe or Zoho Books objects, see below |
| A return still in transit | No | The seeded return goes on to received |

### What the demo cannot show, and why

- **Money that really moved.** The demo orders and the reserved original have no Stripe payment,
  invoice, Payment Link or Books invoice, and no invented provider id is written for them. The
  refund of the returned order is recorded as failed ("Order missing stripe_payment_intent_id"),
  not sent. Anything that needs a real Stripe or Zoho Books object (a paid or invoiced original, a
  sent refund, "Open in Stripe" links) needs live provider data: create it with Stripe test mode
  and the Shop's own test flow.
- **A return still in transit.** The seeded return is received (the "returned" state). Staff can
  open another by cancelling a delivered demo order after possession in LAX Admin.
- **A reserved original on lax.art.** lax.art has no reserved state (`shop_sale_state` is for
  sale, price on application or sold), so the reserved "Quiet Orchard" still shows there as for sale
  at £1,450. The reservation is visible in LAX Admin only. A public "Reserved" label would be a
  product change, not a seed change.

Events the Bid seeds write carry the producer `demo-seed`; the notification fan-out and the
collection notices skip them, so no one is emailed about demo data. The Shop seed runs real Shop
handlers and services, so its events (such as `shop.fulfilment.dispatched`,
`shop.print.pack_confirmed`, `shop.possession.recorded`, `shop.cancellation.requested` and
`shop.original_sale.reserved`) carry `shop-api`; no email is sent because the seed buyers have no
email address. The Worker's Zoho fulfilment mirror subscribes to some of them, as it already does to
the demo orders' `shop.order.paid`.

## Run it

```sh
DATABASE_URL_SHOP=<test shop address> pnpm --filter @auction/shop-api seed:demo-full
```

It is the Shop half of **Worker task (test)** `demo-full`. Run it again at any time: a step runs
only on a row the seed itself last moved (its audit trail shows `seed:demo-shop-states`), so work
staff did on an item is kept and nothing outside the seed's own rows is touched. The returned order
and the reservation are written once; if staff cancel or complete the reservation it is not made
again, and a later run never sets "Quiet Orchard" (or any seeded original with a live or completed
sale) back to for sale.

If a run stops part-way (a lost connection, say), the next run finishes the remaining steps from
where it stopped. Each step has a fixed idempotency key, so nothing is done twice.

The run prints one line per state it left alone because staff had taken it on (`demo shop state not
seeded: ...`). If a state cannot be seeded at all (a demo order or "Quiet Orchard" is missing, for
example because `seed:catalogue` has not run on this database), the run fails with a message naming
each missing state and exits non-zero.

## Zoho sandbox test data

The Zoho sandbox sends test artworks whose stock codes carry the Zoho artist codes AR, BI and CM
(`LAX-ORI-AR-PC-26-0001` to `-0006`, `LAX-ORI-BI-PC-26-0001` to `-0004`,
`LAX-ORI-CM-PC-26-0001` to `-0003` and the print `LAX-PRI-AR-PC-26-0001`). To walk the From
Zoho flow with them on test, LAX needs records of its own, which `seed:zoho-sandbox-test`
(`apps/shop-api/src/infrastructure/seed/zoho-sandbox-test-seed.ts`) writes:

| Record | What is seeded | Unblocks |
| --- | --- | --- |
| lax.art artists | "Ada Rowe (test)" (AR), "Ben Ilsley (test)" (BI), "Cleo Marsh (test)" (CM). Invented, no portrait or personal data, not placed on either home page. They are active, so they appear in the TEST lax.art artist list | "Offer on lax.art" ("No lax.art artist has Zoho artist code AR") |
| Stock locations | Gallery floor, Storeroom, At the framer, In transit | "Move..." ("No locations to move to") |
| Test consignor | The client "Test consignor (Zoho sandbox)", set as the consignor of each sandbox original in the register that has none yet | "No consignor is set for this work" (the auction checkbox fallback) |
| Test agreement | One agreement for the test consignor covering LAX Bid, lax.art and private sale, from the day of the first run, with no end and no lowest price. Its signed-file key names no stored file, so its "Download" has nothing to fetch | "Offer at auction" ("No agreement covers LAX Bid for this work's consignor") and the lax.art warning "No agreement covers lax.art" |

Consignors are kept in LAX (Set consignor on the From Zoho record), not read from Zoho, so nothing
has to be set in the Zoho sandbox for them. The sandbox only has to keep sending the artist codes
above in its stock codes. The seed never calls Zoho.

Run it with **Worker task (test)**, task `zoho-sandbox-test` (it is also part of `demo-full`), or by
hand as the owner of the test database:

```sh
DATABASE_URL=<test owner address> APP_ENV=test pnpm --filter @auction/shop-api seed:zoho-sandbox-test
```

`scripts/test-env/seed-art-demo.sh` runs it as its `zoho` step. Like the other seeds it refuses
production and any database without the demo seed mark. It can be run again at any time and keeps
staff work: a location staff retired stays retired, a consignor staff set is kept, the agreement
is added only while the test consignor has no agreement at all (so one staff replaced or retired is
kept, and a retired one is not replaced), a
seeded artist whose slug or code staff changed is left as they set it, and a Zoho
artist code another artist already holds is left with that artist and listed under `skipped`.
Sandbox artworks the Zoho sync has not brought in yet are listed under `awaitingSync`; run the seed
again after the sync to set their consignor. Prints have no consignor.

## Items that go stale (clock-bound)

Because each item is written once, three of them are fixed to the day of the first run and are not
refilled by later runs:

| Item | Shown for about |
| --- | --- |
| Collection booking (slot about 3 days after the first run) | 3 days, then it is no longer "Upcoming" |
| Private sale offer (expires 5 days after the first run) | 5 days, then the offer has lapsed |
| Data request (requested 24 days before, due a month after the first run) | about a week, then it is overdue |

The other items have no date that passes. To show the three again, do not edit them in place. Either
restore a fresh copy of the test database (then mark it, see above) and run the seed, or an operator
deletes only seed-owned rows (ids with the prefixes `df93…` booking, `df97…`/`df98…` deal, `df9a…`
export, and their `demo-seed` events) that staff have not worked on, then runs the seed again. Check
each row is still in its seeded state first (booking `booked`, deal at `offer`, export open); a row
staff have changed is theirs and is left alone. A separate refresh command is deliberately not
provided: rewriting rows that staff may have touched is the risk the insert-once design avoids.
