import { randomUUID } from "node:crypto";
import pg from "pg";
import { ORGANISATION_JOURNEY_IDS } from "./organisation-journeys";

/**
 * A lot made for one journey, copied from a seeded open English lot, so no other journey sees its
 * bids. It is removed again afterwards, with everything that hangs off it. Needs `DATABASE_URL`.
 */

export type TestLot = {
  id: string;
  /** Any slug works in the address; the lot is found by its id. */
  path: string;
  title: string;
  db: pg.Client;
};

export const testLotSkipReason: string | null = process.env.DATABASE_URL
  ? null
  : "Set DATABASE_URL to the stack's database: this journey makes and removes its own lot.";

export async function withTestLot<T>(
  options: { title: string; start: number; increment: number },
  run: (lot: TestLot) => Promise<T>,
): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error(testLotSkipReason ?? "DATABASE_URL is required");
  const db = new pg.Client({ connectionString });
  await db.connect();
  const id = randomUUID();
  let failure: unknown;
  let result: T | undefined;
  try {
    await db.query("create temp table lot_copy as select * from lot where id = $1", [
      ORGANISATION_JOURNEY_IDS.lotForOwner,
    ]);
    await db.query(
      `update lot_copy
          set id = $1, title = $4, current_price = $2, starting_price = $2,
              min_bid_increment = $3, reserve_price = null, buy_now_price = null,
              start_time = now() - interval '1 hour', end_time = now() + interval '3 hours',
              extended_until = null, winner_id = null, lot_number = 9998, status = 'active'`,
      [id, options.start, options.increment, options.title],
    );
    await db.query("insert into lot select * from lot_copy");
    result = await run({ id, path: `/lot/e2e-test-lot/${id}`, title: options.title, db });
  } catch (error) {
    failure = error;
  }
  // A cleanup error must not hide the journey's own failure: report it beside it instead. A lot
  // left behind would fail the next run on the (sale_id, lot_number) index, so it is never silent.
  const cleanupError = await db
    .query("delete from bid where lot_id = $1", [id])
    .then(() => db.query("delete from lot where id = $1", [id]))
    .then(
      () => undefined,
      (error: unknown) => error,
    );
  await db.end();
  if (failure !== undefined) {
    if (cleanupError) console.error(`Could not remove the E2E test lot ${id}:`, cleanupError);
    throw failure;
  }
  if (cleanupError) throw cleanupError;
  return result as T;
}
