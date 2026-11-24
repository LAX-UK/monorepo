import { fixtureImages } from "./fixtures.mjs";
import { planHomeState } from "./state-plan.mjs";

/**
 * Moves the seeded sales into `state` (state-plan.mjs) and points their pictures at the local
 * fixtures. `client` is a connected pg client; returns how many sales moved. Plain updates on the
 * seed rows: the role needs no more than the update rights of the owner role.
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
    for (const [index, sale] of plan.entries()) {
      await client.query(
        `update sale set status = $2, start_time = $3, end_time = $4, cover_images = $5
         where id = $1`,
        [sale.id, sale.status, sale.startTime, sale.endTime, fixtureImages(index, 3)],
      );
      await client.query("update lot set images = $2 where sale_id = $1", [
        sale.id,
        fixtureImages(index, 1),
      ]);
    }
    await client.query("commit");
    return plan.length;
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}
