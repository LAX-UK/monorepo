import { randomUUID } from "node:crypto";
import pg from "pg";

/**
 * Extra sales for one journey that needs a long list (a picker that must scroll), copied from the
 * seeded open online sale so the list is long whatever the seed holds. They are removed again
 * afterwards. Needs `DATABASE_URL`, which the browser gates already have.
 */

const SEEDED_ONLINE_SALE = "e1000010-0000-4000-8000-000000000010";
const TITLE_PREFIX = "Picker e2e sale";

/** Null when the journey can run. Outside CI a missing database skips; in CI it must fail instead. */
export const extraSalesSkipReason: string | null = process.env.DATABASE_URL
  ? null
  : "Set DATABASE_URL to the stack's database: this journey makes and removes its own sales.";

/** Deletes exactly the sales this run inserted, by id. */
async function remove(db: pg.Client, ids: string[]) {
  if (ids.length === 0) return;
  await db.query("delete from sale where id = any($1::uuid[])", [ids]);
}

export async function withExtraSales<T>(count: number, run: () => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error(extraSalesSkipReason ?? "DATABASE_URL is required");
  const db = new pg.Client({ connectionString });
  await db.connect();
  const insertedIds: string[] = [];
  let failure: unknown;
  let result: T | undefined;
  try {
    for (let n = 1; n <= count; n += 1) {
      const table = `e2e_extra_sale_${n}`;
      const id = randomUUID();
      await db.query(`create temp table ${table} as select * from sale where id = $1`, [
        SEEDED_ONLINE_SALE,
      ]);
      await db.query(
        `update ${table} set id = $1, title = $2, status = 'scheduled', home_pin_order = null,
           start_time = now() + interval '30 days', end_time = now() + interval '31 days'`,
        [id, `${TITLE_PREFIX} ${String(n).padStart(2, "0")}`],
      );
      await db.query(`insert into sale select * from ${table}`);
      insertedIds.push(id);
      await db.query(`drop table ${table}`);
    }
    result = await run();
  } catch (error) {
    failure = error;
  }
  const cleanupError = await remove(db, insertedIds).then(
    () => undefined,
    (error: unknown) => error,
  );
  await db.end();
  if (failure !== undefined) {
    if (cleanupError) console.error("Could not remove the picker E2E sales:", cleanupError);
    throw failure;
  }
  if (cleanupError) throw cleanupError;
  return result as T;
}
