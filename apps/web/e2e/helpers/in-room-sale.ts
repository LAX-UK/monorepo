import { randomUUID } from "node:crypto";
import pg from "pg";
import { ORGANISATION_JOURNEY_IDS } from "./organisation-journeys";

/**
 * An in-room-only sale made for one journey: a week away, with a venue, a viewing window that is
 * open now, a stream address and three lots, copied from the seeded open online sale and its lot
 * so no other journey sees it. It is removed again afterwards. Needs `DATABASE_URL`.
 */

const SEEDED_ONLINE_SALE = "e1000010-0000-4000-8000-000000000010";
const IN_ROOM_SALE = "e1000098-0000-4000-8000-000000000098";
const LOT_COUNT = 3;

export type InRoomSale = {
  id: string;
  title: string;
  /** The lots in order of sale, each with the address that opens its page. */
  lots: { id: string; title: string; lotNumber: number; path: string }[];
};

export const inRoomSaleSkipReason: string | null = process.env.DATABASE_URL
  ? null
  : "Set DATABASE_URL to the stack's database: this journey makes and removes its own sale.";

async function remove(db: pg.Client) {
  await db.query("delete from lot where sale_id = $1", [IN_ROOM_SALE]);
  await db.query("delete from sale where id = $1", [IN_ROOM_SALE]);
}

export async function withInRoomSale<T>(run: (sale: InRoomSale) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error(inRoomSaleSkipReason ?? "DATABASE_URL is required");
  const db = new pg.Client({ connectionString });
  await db.connect();
  const title = "In-room page e2e: The Winter Room";
  const lots: InRoomSale["lots"] = [];
  let failure: unknown;
  let result: T | undefined;
  try {
    // A sale a stopped run left behind is cleared first, so the fixture is always fresh.
    await remove(db);
    await db.query("begin");
    await db.query(
      "create temp table e2e_sale on commit drop as select * from sale where id = $1",
      [SEEDED_ONLINE_SALE],
    );
    await db.query(
      `update e2e_sale set id = $1, title = $2, status = 'scheduled', delivery_mode = 'onsite',
         allow_online_bids_before_go_live = false,
         start_time = now() + interval '7 days', end_time = now() + interval '7 days 6 hours',
         preview_start_time = now() - interval '1 day', home_pin_order = null,
         location_name = 'Test Saleroom', location_city = 'London', location_country = 'GB',
         stream_url = 'https://stream.example.test/e2e-in-room'`,
      [IN_ROOM_SALE, title],
    );
    await db.query("insert into sale select * from e2e_sale");
    for (let n = 1; n <= LOT_COUNT; n += 1) {
      const id = randomUUID();
      const lotTitle = `In-room e2e lot ${n}`;
      await db.query(
        "create temp table e2e_lot on commit drop as select * from lot where id = $1",
        [ORGANISATION_JOURNEY_IDS.lotForOwner],
      );
      await db.query(
        `update e2e_lot set id = $1, sale_id = $2, title = $3, lot_number = $4,
           status = 'scheduled', artwork_register_id = null, winner_id = null,
           buyer_legal_entity_id = null, current_price = starting_price,
           start_time = now() + interval '7 days', end_time = now() + interval '7 days 6 hours'`,
        [id, IN_ROOM_SALE, lotTitle, n],
      );
      await db.query("insert into lot select * from e2e_lot");
      await db.query("drop table e2e_lot");
      lots.push({ id, title: lotTitle, lotNumber: n, path: `/lot/in-room-e2e-lot-${n}/${id}` });
    }
    await db.query("commit");
    result = await run({ id: IN_ROOM_SALE, title, lots });
  } catch (error) {
    failure = error;
    await db.query("rollback").catch(() => undefined);
  }
  // A cleanup error must not hide the journey's own failure: report it beside it instead.
  const cleanupError = await remove(db).then(
    () => undefined,
    (error: unknown) => error,
  );
  await db.end();
  if (failure !== undefined) {
    if (cleanupError)
      console.error(`Could not remove the in-room E2E sale ${IN_ROOM_SALE}:`, cleanupError);
    throw failure;
  }
  if (cleanupError) throw cleanupError;
  return result as T;
}
