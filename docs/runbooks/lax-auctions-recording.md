# LAX Auctions recording

Bid records when a person's account was created during a LAX Auctions sign-in, and the first and
latest time LAX Account signed them in there. The design is `docs/design/lax-auctions-joined-via.md`.

## The start date

`LAX_AUCTIONS_RECORDING_FROM` (an ISO date-time) is read by the API and the worker and must be the
same in both. Empty means recording has not started: sign-ins and joined events are not recorded.

Set it to the moment it is configured, and only once both writers are live (the sign-in route and
the worker projector). A joined event only counts for an account created at or after the value, so:

- a value in the future drops every account created until then, and the worker refuses to start
  with one;
- a value long before the moment it was configured counts accounts that were created before the
  records were kept, and the worker logs a warning when it is more than a day before its start.

The worker checks the value when it starts. Changing it needs a restart of the API and the worker.

## The relay

The worker copies Identity's outbox into the domain event log on its own timer, apart from the
projectors. Before it moves past a batch it waits (two seconds) for sessions that are writing to the
outbox, so a row that commits late is not skipped.

- A batch held back by an open writer is logged as `identity outbox relay waiting for open writers`
  with the writer's backend id and how long its transaction has been open, and the reason is stored
  on the relay's `projector_state` row (`identity_lifecycle_outbox_relay`). It clears when the relay
  next copies a batch.
- If the oldest row not yet copied is more than five minutes old, the worker logs an error and
  reports `identity_outbox_relay_lagging` to Sentry, then repeats every thirty minutes while it
  lasts. The age is also the gauge `auction_identity_outbox_relay_lag_seconds`.
- A writer that stays open for minutes is a stuck transaction. Find it by the backend id in the log
  (`pg_stat_activity`) and end it only after checking what it is doing.
