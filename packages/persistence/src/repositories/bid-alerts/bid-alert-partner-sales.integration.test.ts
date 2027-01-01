import { randomUUID } from "node:crypto";
import type { PendingMatch } from "@auction/alerts";
import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { holdAlertTablesLock } from "../../testing/alert-tables-lock.js";
import { BidAlertLotReader, BidAlertMatchValidator, BidAlertSaleReader } from "./index.js";

const url = process.env.DATABASE_URL;
const HAS_DB = Boolean(url);
// biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
const db = HAS_DB ? createDb(url!) : (null as never);

/** A draft sale with one linked lot, as the ATG sync leaves it once published. */
async function insertAtgSale(distribution: "public_marketplace" | "private_test") {
  const ownerId = randomUUID();
  await db.execute(
    sql`insert into "user" (id, email, name, created_at, updated_at) values (${ownerId}, ${`${ownerId}@example.com`}, 'Probe', now(), now())`,
  );
  const entityId = randomUUID();
  await db.execute(sql`
    insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
    values (${entityId}, 'Partner alerts test house', 'organisation', 'gallery', ${ownerId}, 'approved')`);
  const saleId = randomUUID();
  await db.execute(sql`
    insert into sale (id, title, status, start_time, end_time, delivery_mode, created_by_legal_entity_id)
    values (${saleId}, 'Modern British', 'draft', '2027-01-18T10:00:00Z', '2027-01-26T18:00:00Z',
      'online', ${entityId})`);
  const lotId = randomUUID();
  await db.execute(sql`
    insert into lot (id, sale_id, seller_legal_entity_id, title, auction_type, starting_price,
      current_price, start_time, end_time, status)
    values (${lotId}, ${saleId}, ${entityId}, 'Low tide', 'english', '1000.00', '1000.00',
      '2027-01-18T10:00:00Z', '2027-01-26T18:00:00Z', 'draft')`);
  await db.execute(sql`
    insert into atg_auction_link (sale_id, atg_auction_id, remote_status, distribution)
    values (${saleId}, ${randomUUID()}, 'published', ${distribution})`);
  await db.execute(sql`
    insert into atg_lot_link (lot_id, sale_id, atg_lot_id)
    values (${lotId}, ${saleId}, ${randomUUID()})`);
  return { saleId, lotId };
}

/** Other suites list every live ATG sale, so none of these rows may outlive the test. */
async function removeAtgSale({ saleId, lotId }: { saleId: string; lotId: string }) {
  await db.execute(sql`delete from atg_lot_link where sale_id = ${saleId}`);
  await db.execute(sql`delete from atg_auction_link where sale_id = ${saleId}`);
  await db.execute(sql`delete from lot where id = ${lotId}`);
  await db.execute(sql`delete from sale where id = ${saleId}`);
}

const saleMatch = (saleId: string) =>
  ({ id: `match-${saleId}`, itemKey: `sale:${saleId}` }) as PendingMatch;

holdAlertTablesLock({ beforeAll, afterAll }, "shared");

describe.skipIf(!HAS_DB)("Bid alert reads for partner sales (integration)", () => {
  const sales = new BidAlertSaleReader(db);
  const lots = new BidAlertLotReader(db);
  const validator = new BidAlertMatchValidator(db);
  const inserted: Awaited<ReturnType<typeof insertAtgSale>>[] = [];
  const atgSale = async (distribution: Parameters<typeof insertAtgSale>[0]) => {
    const rows = await insertAtgSale(distribution);
    inserted.push(rows);
    return rows;
  };

  afterEach(async () => {
    for (const rows of inserted.splice(0)) await removeAtgSale(rows);
  });

  it("reads a publicly listed ATG sale and its lots, and keeps its match", async () => {
    const { saleId, lotId } = await atgSale("public_marketplace");

    expect(await sales.find(saleId)).toMatchObject({ status: "draft", partner: "atg" });
    expect(await lots.partnerLotIds(saleId)).toEqual([lotId]);
    expect(await lots.findAlertable([lotId])).toMatchObject([{ id: lotId, partner: "atg" }]);
    expect(await validator.staleMatches([saleMatch(saleId)])).toEqual(new Map());
  });

  it("treats a private test auction as not on sale", async () => {
    const { saleId, lotId } = await atgSale("private_test");

    expect(await sales.find(saleId)).toMatchObject({ partner: null });
    expect(await lots.findAlertable([lotId])).toEqual([]);
    expect((await validator.staleMatches([saleMatch(saleId)])).size).toBe(1);
  });
});
