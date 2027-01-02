import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { holdAlertTablesLock } from "../testing/alert-tables-lock.js";
import { DrizzleClosingSoonEmailLotRepository } from "./drizzle-closing-soon-email-lot.repository.js";
import { DrizzlePartnerClosingTodayReader } from "./drizzle-partner-closing-today.reader.js";

const url = process.env.DATABASE_URL;
const HAS_DB = Boolean(url);
// biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
const db = HAS_DB ? createDb(url!) : (null as never);

const NOW = new Date("2027-01-26T09:00:00Z");
const UNTIL = new Date("2027-01-27T09:00:00Z");

type Setup = {
  distribution?: "public_marketplace" | "private_test";
  auctionType?: "Timed" | "Live";
};

type Fixture = {
  userId: string;
  entityId: string;
  saleId: string;
  lotIds: [string, string];
};

/** A watched two-lot draft sale, published on the partner platform, closing on the day. */
async function insertWatchedSale({
  distribution = "public_marketplace",
  auctionType = "Timed",
}: Setup = {}): Promise<Fixture> {
  const userId = randomUUID();
  await db.execute(
    sql`insert into "user" (id, email, name, created_at, updated_at) values (${userId}, ${`${userId}@example.com`}, 'Probe', now(), now())`,
  );
  const entityId = randomUUID();
  await db.execute(sql`
    insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
    values (${entityId}, 'Closing today test house', 'organisation', 'gallery', ${userId}, 'approved')`);
  const saleId = randomUUID();
  await db.execute(sql`
    insert into sale (id, title, status, start_time, end_time, delivery_mode, created_by_legal_entity_id)
    values (${saleId}, 'Winter paintings', 'draft', '2027-01-18T10:00:00Z', '2027-01-26T19:00:00Z',
      'online', ${entityId})`);
  await db.execute(sql`
    insert into atg_auction_link (sale_id, atg_auction_id, remote_status, distribution, auction_type,
      white_label_url)
    values (${saleId}, ${randomUUID()}, 'published', ${distribution}, ${auctionType},
      'https://auctions.lax.bid/auctions/1/a')`);
  const lotIds: [string, string] = [randomUUID(), randomUUID()];
  for (const lotId of lotIds) {
    await db.execute(sql`
      insert into lot (id, sale_id, seller_legal_entity_id, title, auction_type, starting_price,
        current_price, start_time, end_time, status)
      values (${lotId}, ${saleId}, ${entityId}, 'Low tide', 'english', '1000.00', '1000.00',
        '2027-01-18T10:00:00Z', '2027-01-26T19:00:00Z', 'draft')`);
    await db.execute(sql`
      insert into atg_lot_link (lot_id, sale_id, atg_lot_id)
      values (${lotId}, ${saleId}, ${randomUUID()})`);
    await db.execute(sql`insert into watchlist (user_id, lot_id) values (${userId}, ${lotId})`);
  }
  return { userId, entityId, saleId, lotIds };
}

/** Other suites list every live partner sale, so none of these rows may outlive the test. */
async function removeSale({ saleId, userId }: Fixture) {
  await db.execute(sql`delete from watchlist where user_id = ${userId}`);
  await db.execute(sql`delete from atg_lot_link where sale_id = ${saleId}`);
  await db.execute(sql`delete from atg_auction_link where sale_id = ${saleId}`);
  await db.execute(sql`delete from lot where sale_id = ${saleId}`);
  await db.execute(sql`delete from sale where id = ${saleId}`);
}

holdAlertTablesLock({ beforeAll, afterAll }, "shared");

describe.skipIf(!HAS_DB)("DrizzlePartnerClosingTodayReader (integration)", () => {
  const reader = new DrizzlePartnerClosingTodayReader(db);
  const inserted: Fixture[] = [];
  const watched = async (setup?: Setup) => {
    const fixture = await insertWatchedSale(setup);
    inserted.push(fixture);
    return fixture;
  };
  const watchesOf = async ({ userId }: Fixture, now = NOW, until = UNTIL) =>
    (await reader.listWatches(now, until)).filter((w) => w.userId === userId);

  afterEach(async () => {
    for (const fixture of inserted.splice(0)) await removeSale(fixture);
  });

  it("lists the watched lots of a public timed sale closing in the window", async () => {
    const sale = await watched();
    const rows = await watchesOf(sale);
    expect(rows.map((r) => r.lotId).sort()).toEqual([...sale.lotIds].sort());
    expect(rows[0]).toMatchObject({
      saleId: sale.saleId,
      partnerSaleUrl: "https://auctions.lax.bid/auctions/1/a",
    });
  });

  it("leaves out private auctions, live auctions and sales outside the window", async () => {
    expect(await watchesOf(await watched({ distribution: "private_test" }))).toEqual([]);
    expect(await watchesOf(await watched({ auctionType: "Live" }))).toEqual([]);
    const sale = await watched();
    expect(await watchesOf(sale, new Date("2027-01-26T19:00:00Z"))).toEqual([]);
    expect(await watchesOf(sale, NOW, new Date("2027-01-26T12:00:00Z"))).toEqual([]);
  });

  it("leaves out withdrawn lots and lots that have already ended", async () => {
    const sale = await watched();
    const [withdrawn, ended] = sale.lotIds;
    await db.execute(sql`update lot set status = 'cancelled' where id = ${withdrawn}`);
    await db.execute(sql`update atg_lot_link set sold = true where lot_id = ${ended}`);
    expect(await watchesOf(sale)).toEqual([]);
  });

  it("leaves a person out of a sale once they were told about one of its lots", async () => {
    const sale = await watched();
    await new DrizzleClosingSoonEmailLotRepository(db).markCovered(
      sale.userId,
      [sale.lotIds[0]],
      `partner_closing_today:${sale.saleId}:${sale.userId}`,
    );
    expect(await watchesOf(sale)).toEqual([]);
  });
});
