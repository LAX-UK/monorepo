import { lotStatusFor, planHomeState } from "./state-plan.mjs";

/**
 * Moves the seeded sales into `state` (state-plan.mjs): status and dates, and each moved sale's
 * lots to the status that matches it, so a coming sale's lots are open to preview as they are in
 * life (a seeded ended sale's lots are `ended` and would never show). The pictures were
 * pointed at the fixtures once, before the stack started (use-fixture-images.mjs). `client` is a
 * connected pg client; returns how many sales moved. Plain updates on the seed rows: the role
 * needs no more than the update rights of the owner role.
 *
 * The plan holds only because the job runs the API with LIFECYCLE_EXECUTION_OWNER=worker and no
 * worker, so no lifecycle sweep re-derives sale status from the lots while a state is measured.
 */
export async function moveSalesTo(client, state, now = new Date()) {
  try {
    await client.query("begin");
    const { rows } = await client.query(
      `select id from sale
       where is_test = false and deleted_at is null and status in ('active', 'scheduled', 'ended')
       order by id`,
    );
    const plan = planHomeState(
      state,
      rows.map((row) => row.id),
      now,
    );
    for (const sale of plan) {
      await client.query(
        "update sale set status = $2, start_time = $3, end_time = $4 where id = $1",
        [sale.id, sale.status, sale.startTime, sale.endTime],
      );
      const lotStatus = lotStatusFor(sale.status);
      if (lotStatus) {
        await client.query(
          "update lot set status = $2 where sale_id = $1 and status not in ('draft', 'cancelled', 'voided')",
          [sale.id, lotStatus],
        );
      }
    }
    await client.query("commit");
    return plan.length;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}
