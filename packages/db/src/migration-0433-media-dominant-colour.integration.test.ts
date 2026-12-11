import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransactionThrough } from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0433_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0433_media_dominant_colour");
/** The journal times of the migration before 0433, and of 0433 itself. */
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0433 = journal.entries[at]?.when ?? 0;

type Pool = import("pg").Pool;

const insertMedia = (pool: Pool, key: string, hex: string | null) =>
  pool.query(
    `insert into media_asset (key, width, height, blur_data_url, dominant_hex)
     values ($1, 10, 10, 'data:image/webp;base64,AA', $2)`,
    [key, hex],
  );

const insertShopMedia = (pool: Pool, key: string, hex: string | null) =>
  pool.query(
    `insert into shop_media_asset (key, kind, status, content_type, byte_size, dominant_hex)
     values ($1, 'artwork_image', 'active', 'image/jpeg', 10, $2)`,
    [key, hex],
  );

async function columnCount(pool: Pool): Promise<number> {
  const { rowCount } = await pool.query(
    `select 1 from information_schema.columns
      where column_name = 'dominant_hex' and table_name in ('media_asset', 'shop_media_asset')`,
  );
  return rowCount ?? 0;
}

describe.skipIf(!migrationUrl)("migration 0433 media dominant colour", { timeout: 180_000 }, () => {
  it("adds an empty column to both tables and keeps the rows that were there", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
      await pool.query(
        `insert into media_asset (key, width, height, blur_data_url)
         values ('before.jpg', 10, 10, 'data:image/webp;base64,AA')`,
      );
      await pool.query(
        `insert into shop_media_asset (key, kind, status, content_type, byte_size)
         values ('before-shop.jpg', 'artwork_image', 'active', 'image/jpeg', 10)`,
      );
      await runMigrationsPerTransactionThrough(pool, WHEN_0433);

      const bid = await pool.query("select dominant_hex from media_asset where key = 'before.jpg'");
      const shop = await pool.query(
        "select dominant_hex from shop_media_asset where key = 'before-shop.jpg'",
      );
      expect(bid.rows[0]).toEqual({ dominant_hex: null });
      expect(shop.rows[0]).toEqual({ dominant_hex: null });
      expect(await columnCount(pool)).toBe(2);
    });
  });

  it("accepts a lowercase #rrggbb or nothing, and refuses anything else, on both tables", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0433);
      await insertMedia(pool, "ok.jpg", "#0a1b2c");
      await insertMedia(pool, "none.jpg", null);
      await insertShopMedia(pool, "ok-shop.jpg", "#ffffff");
      await insertShopMedia(pool, "none-shop.jpg", null);

      for (const bad of ["#0A1B2C", "0a1b2c", "#0a1b2", "#0a1b2cd", "#gggggg", "red", ""]) {
        await expect(insertMedia(pool, `bad-${bad}.jpg`, bad)).rejects.toThrow(
          /dominant_hex_check/,
        );
        await expect(insertShopMedia(pool, `bad-shop-${bad}.jpg`, bad)).rejects.toThrow(
          /dominant_hex_check/,
        );
      }
    });
  });

  it("rolls back, runs twice without error, and can be applied again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0433);
      await insertMedia(pool, "kept.jpg", "#123456");

      await pool.query(rollback);
      expect(await columnCount(pool)).toBe(0);
      const kept = await pool.query("select key from media_asset where key = 'kept.jpg'");
      expect(kept.rowCount).toBe(1);
      const ledger = await pool.query(
        "select 1 from drizzle.__drizzle_migrations where created_at = $1",
        [WHEN_0433],
      );
      expect(ledger.rowCount).toBe(0);

      await pool.query(rollback);
      await runMigrationsPerTransactionThrough(pool, WHEN_0433);
      expect(await columnCount(pool)).toBe(2);
    });
  });
});
