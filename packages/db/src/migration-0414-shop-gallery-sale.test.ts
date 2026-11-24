import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  shopGalleryPaymentMethodEnum,
  shopGallerySale,
  shopSalesChannelEnum,
} from "./schema/shop-commerce.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0414_shop_gallery_sale";
const migration = read(`${TAG}.sql`);
const rollback = read("0414_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0414 shop gallery sale", () => {
  it("is journalled after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(at).toBeGreaterThan(0);
    // 0413 is #1688's (the catalogue flip), merged ahead of this one. Until it lands, 0412 is the
    // entry before; idx 405 is left for it either way, so the two never share an idx or `when`.
    expect(["0412_zoho_catalogue_migration", "0413_zoho_catalogue_flip"]).toContain(previous?.tag);
    expect(entry?.idx).toBe(406);
    expect(entry?.when).toBe(1814011200000);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("adds the gallery channel and the payment methods the schema declares", () => {
    expect(shopSalesChannelEnum.enumValues).toEqual(["shop", "art", "gallery"]);
    expect(migration).toContain(
      `ALTER TYPE "public"."shop_sales_channel" ADD VALUE IF NOT EXISTS 'gallery';`,
    );
    expect(shopGalleryPaymentMethodEnum.enumValues).toEqual([
      "card_terminal",
      "bank_transfer",
      "cash",
    ]);
    expect(migration).toContain("AS ENUM ('card_terminal', 'bank_transfer', 'cash')");
  });

  it("never uses the new label as an enum value in its own transaction", () => {
    // PostgreSQL refuses a label added in the same transaction. Besides the ALTER TYPE, the label
    // appears only compared as text, in the checks that keep it off artworks and originals.
    const statements = migration.replace(/^--.*$/gm, "");
    expect(statements.match(/'gallery'/g)).toHaveLength(3);
    expect(statements.match(/"sales_channel"::text <> 'gallery'/g)).toHaveLength(2);
  });

  it("keeps gallery off artworks and originals, and the rollback drops those checks", () => {
    for (const name of [
      "shop_artwork_sales_channel_not_gallery",
      "shop_original_sale_sales_channel_not_gallery",
    ]) {
      expect(migration).toContain(`VALIDATE CONSTRAINT "${name}"`);
      expect(rollback).toContain(`DROP CONSTRAINT IF EXISTS "${name}"`);
    }
  });

  it("creates every column the schema declares", () => {
    const columns = getTableConfig(shopGallerySale).columns.map((column) => column.name);
    for (const column of columns) {
      expect(migration, column).toContain(`"${column}"`);
    }
    expect(columns.sort()).toEqual(
      [
        "order_id",
        "payment_method",
        "payment_reference",
        "client_party_id",
        "recorded_by_subject_id",
        "paid_in_full_at",
        "paid_in_full_by_subject_id",
        "cancelled_at",
        "cancelled_by_subject_id",
        "created_at",
        "updated_at",
      ].sort(),
    );
  });

  it("rolls back only an empty table, and keeps the label as 0245 does", () => {
    expect(rollback).toMatch(/RAISE EXCEPTION 'shop_gallery_sale has rows/);
    expect(rollback).toContain(`DROP TABLE IF EXISTS "shop_gallery_sale";`);
    expect(rollback).toContain(`DROP TYPE IF EXISTS "public"."shop_gallery_payment_method";`);
    expect(rollback).not.toMatch(/DROP TYPE[^;]*shop_sales_channel/);
  });
});
