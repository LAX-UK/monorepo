import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  API_DENY_TABLES,
  SHOP_COMMERCE_APPEND_ONLY_TABLES,
  SHOP_COMMERCE_TABLES,
  WORKER_DENY_TABLES,
} from "./migrate-roles.js";
import { shopPayoutRefundAdjustment } from "./schema/shop-commerce.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0437_shop_refund_adjustment";
const migration = read(`${TAG}.sql`);
const rollback = read("0437_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};

describe("migration 0437 shop refund adjustment", () => {
  it("is journalled once, right after the previous migration, with a later timestamp", () => {
    const index = journal.entries.findIndex((e) => e.tag === TAG);
    expect(index).toBeGreaterThan(0);
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(journal.entries[index]?.idx).toBe((journal.entries[index - 1]?.idx ?? 0) + 1);
    expect(journal.entries[index]?.when).toBeGreaterThan(journal.entries[index - 1]?.when ?? 0);
    expect(journal.entries[index]?.when).toBe(1815998400000);
  });

  it("only adds: it does not rewrite or drop anything that exists", () => {
    expect(migration).toMatch(/SET LOCAL lock_timeout = '5s'/);
    const statements = migration
      .split("\n")
      .filter((line) => !line.trimStart().startsWith("--"))
      .join("\n");
    expect(statements).not.toMatch(/\bINSERT\b|\bUPDATE\b|\bDELETE FROM\b|\bDROP (TABLE|COLUMN)\b/);
  });

  it("creates every column the adjustment schema declares", () => {
    for (const column of Object.values(getTableColumns(shopPayoutRefundAdjustment))) {
      expect(migration).toContain(`"${column.name}"`);
    }
  });

  it("gives shop_app the table and keeps it from api_app and the worker", () => {
    expect([...SHOP_COMMERCE_TABLES]).toContain("shop_payout_refund_adjustment");
    expect([...SHOP_COMMERCE_APPEND_ONLY_TABLES]).not.toContain("shop_payout_refund_adjustment");
    expect([...API_DENY_TABLES]).toContain("shop_payout_refund_adjustment");
    expect([...WORKER_DENY_TABLES]).toContain("shop_payout_refund_adjustment");
  });

  it("is undone by dropping what it added and removing its ledger row", () => {
    expect(rollback).toMatch(/DROP TABLE IF EXISTS "shop_payout_refund_adjustment"/);
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS "refunded_pence"/);
    expect(rollback).toMatch(/DROP COLUMN IF EXISTS "purpose"/);
    expect(rollback).toContain(
      "DELETE FROM drizzle.__drizzle_migrations WHERE created_at = 1815998400000;",
    );
    expect(rollback).toMatch(/^BEGIN;/m);
    expect(rollback).toMatch(/COMMIT;/);
  });
});
