import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildPgConnectionConfig } from "./ssl.js";

const migrationUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../drizzle");
/** The file as one script inside the test's transaction: no breakpoints, BEGIN or COMMIT. */
const script = (name: string) =>
  readFileSync(join(drizzleDir, name), "utf8")
    .replaceAll("--> statement-breakpoint", "")
    .replace(/^BEGIN;$/m, "")
    .replace(/^COMMIT;$/m, "");

/**
 * Runs against a database migrated to the head. Each test runs in a transaction that is always
 * rolled back, so nothing it writes is left behind.
 */
describe.skipIf(!migrationUrl)(
  "migration 0413 shop gallery sale (Postgres)",
  { timeout: 30_000 },
  () => {
    let client: pg.Client;
    let orderId: string;

    beforeAll(async () => {
      client = new pg.Client(buildPgConnectionConfig(migrationUrl as string));
      await client.connect();
    });

    afterAll(async () => {
      await client.end();
    });

    beforeEach(async () => {
      await client.query("BEGIN");
      const order = await client.query<{ id: string }>(
        `insert into shop_order (identity_subject_id, fulfilment, merchandise_subtotal_pence,
         fulfilment_surcharge_pence, total_pence, idempotency_key, sales_channel)
       values ('gallery:mig-0413', 'collect_new_cavendish', 45000, 0, 45000, 'mig-0413', 'gallery')
       returning id`,
      );
      orderId = order.rows[0]?.id as string;
    });

    afterEach(async () => {
      await client.query("ROLLBACK");
    });

    it("stores a gallery order's payment method and reference", async () => {
      await client.query(
        `insert into shop_gallery_sale (order_id, payment_method, payment_reference, recorded_by_subject_id)
       values ($1, 'card_terminal', 'T-0042', 'staff:mig')`,
        [orderId],
      );
      const row = await client.query(
        `select o.sales_channel::text as channel, g.payment_method::text as method, g.payment_reference
         from shop_gallery_sale g join shop_order o on o.id = g.order_id where g.order_id = $1`,
        [orderId],
      );
      expect(row.rows[0]).toEqual({
        channel: "gallery",
        method: "card_terminal",
        payment_reference: "T-0042",
      });
    });

    it("refuses an empty or overlong reference, and a sale both paid and cancelled", async () => {
      for (const [sql, constraint] of [
        [
          `insert into shop_gallery_sale (order_id, payment_method, payment_reference, recorded_by_subject_id)
         values ($1, 'cash', '', 'staff:mig')`,
          "shop_gallery_sale_reference_length",
        ],
        [
          `insert into shop_gallery_sale (order_id, payment_method, payment_reference, recorded_by_subject_id)
         values ($1, 'cash', repeat('x', 121), 'staff:mig')`,
          "shop_gallery_sale_reference_length",
        ],
        [
          `insert into shop_gallery_sale (order_id, recorded_by_subject_id, paid_in_full_at)
         values ($1, 'staff:mig', now())`,
          "shop_gallery_sale_paid_has_method",
        ],
        [
          `insert into shop_gallery_sale (order_id, payment_method, recorded_by_subject_id, paid_in_full_at, cancelled_at)
         values ($1, 'cash', 'staff:mig', now(), now())`,
          "shop_gallery_sale_paid_or_cancelled",
        ],
      ] as const) {
        await client.query("SAVEPOINT attempt");
        await expect(client.query(sql, [orderId])).rejects.toMatchObject({ constraint });
        await client.query("ROLLBACK TO SAVEPOINT attempt");
      }
    });

    it("keeps artworks and original sales off the gallery channel with validated checks", async () => {
      const checks = await client.query<{ conname: string; convalidated: boolean; def: string }>(
        `select conname, convalidated, pg_get_constraintdef(oid) as def
         from pg_constraint
        where conname in ('shop_artwork_sales_channel_not_gallery',
                          'shop_original_sale_sales_channel_not_gallery')
        order by conname`,
      );
      expect(checks.rows.map((row) => [row.conname, row.convalidated])).toEqual([
        ["shop_artwork_sales_channel_not_gallery", true],
        ["shop_original_sale_sales_channel_not_gallery", true],
      ]);
      for (const row of checks.rows) expect(row.def).toContain("'gallery'::text");
    });

    it("rolls back while empty, and refuses while a sale is recorded", async () => {
      // Rows other suites left are cleared inside this transaction, which is always rolled back.
      await client.query("DELETE FROM shop_gallery_sale");
      await client.query("SAVEPOINT before_rollback");
      await client.query(script("0413_rollback.sql").replace(/DELETE FROM drizzle[^;]*;/, ""));
      // A second run finds nothing to drop and changes nothing.
      await client.query(script("0413_rollback.sql").replace(/DELETE FROM drizzle[^;]*;/, ""));
      const gone = await client.query("select to_regclass('public.shop_gallery_sale') as t");
      expect(gone.rows[0]?.t).toBeNull();
      // The label stays, so the gallery order is still readable.
      const channel = await client.query(
        "select sales_channel::text as c from shop_order where id = $1",
        [orderId],
      );
      expect(channel.rows[0]?.c).toBe("gallery");
      // Re-running the migration restores the table (idempotent).
      await client.query(script("0413_shop_gallery_sale.sql").replace(/SET LOCAL[^;]*;/, ""));
      await client.query("ROLLBACK TO SAVEPOINT before_rollback");

      await client.query(
        `insert into shop_gallery_sale (order_id, payment_method, recorded_by_subject_id)
       values ($1, 'cash', 'staff:mig')`,
        [orderId],
      );
      await expect(client.query(script("0413_rollback.sql"))).rejects.toThrow(
        /shop_gallery_sale has rows/,
      );
    });
  },
);
