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
    return await run({ id, path: `/lot/e2e-test-lot/${id}`, title: options.title, db });
  } finally {
    // Whatever the journey left, the lot and its rows go; a failed cleanup never hides a result.
    await db.query("delete from bid where lot_id = $1", [id]).catch(() => undefined);
    await db.query("delete from lot where id = $1", [id]).catch(() => undefined);
    await db.end().catch(() => undefined);
  }
}
