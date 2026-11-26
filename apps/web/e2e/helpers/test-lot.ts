import { randomInt, randomUUID } from "node:crypto";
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

export type TestLotOptions = {
  title: string;
  start: number;
  increment: number;
  /** A reserve the lot must reach to sell; none by default. */
  reserve?: number;
  /** Seconds until the lot closes; three hours by default. */
  endsInSeconds?: number;
  /** A lot that has not opened yet: it opens an hour from now and takes maximums, not bids. */
  scheduled?: boolean;
};

export async function withTestLot<T>(
  options: TestLotOptions,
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
    const endsInSeconds = options.endsInSeconds ?? 3 * 60 * 60;
    await db.query(
      `update lot_copy
          set id = $1, title = $4, current_price = $2, starting_price = $2,
              min_bid_increment = $3, reserve_price = $5, buy_now_price = null,
              start_time = case when $7 then now() + interval '1 hour' else now() - interval '1 hour' end,
              end_time = case when $7 then now() + interval '4 hours'
                              else now() + make_interval(secs => $6) end,
              extended_until = null, winner_id = null, lot_number = $8,
              status = (case when $7 then 'scheduled' else 'active' end)::lot_status`,
      [
        id,
        options.start,
        options.increment,
        options.title,
        options.reserve ?? null,
        endsInSeconds,
        options.scheduled ?? false,
        // Unique per lot: (sale_id, lot_number) is unique, and parallel workers copy into one sale.
        100_000 + randomInt(900_000),
      ],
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
