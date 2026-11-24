import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { departmentBySlug } from "@auction/domain";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0417_handbags_accessories_category";
const migration = read(`${TAG}.sql`);
const rollback = read("0417_rollback.sql");
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
const ID = "c1000020-0000-4000-8000-000000000020";
const SLUG = "handbags-accessories";

describe("migration 0417 Handbags & accessories category", () => {
  it("is journalled after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(entry?.idx).toBe((previous?.idx ?? 0) + 1);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("writes only the category row, named and slugged as the domain department, once", () => {
    const statements = migration.replace(/--.*$/gm, "").trim();
    expect(statements).toMatch(
      new RegExp(
        `^INSERT INTO "category" \\("id", "name", "slug", "sort_order"\\)\\s+VALUES \\('${ID}', '[^']+', '${SLUG}', 20\\)\\s+ON CONFLICT DO NOTHING;$`,
      ),
    );
    expect(statements).not.toMatch(/\bUPDATE\b|\bDELETE\b|\bDROP\b|\bALTER\b/);
    const department = departmentBySlug(SLUG);
    expect(department).toBeDefined();
    expect(migration).toContain(`'${department?.label}'`);
  });

  it("uses the id and name the dev seed gives the category, so every environment agrees", () => {
    const seed = readFileSync(join(__dirname, "seed/dev/legacy-demo-seed.ts"), "utf8");
    expect(seed).toContain(`handbags: "${ID}"`);
    expect(seed).toContain(`name: "${departmentBySlug(SLUG)?.label}"`);
  });

  it("rolls back by id and slug, after the buyer interests, and keeps a category in use", () => {
    const interests = rollback.indexOf('DELETE FROM "user_category_interest"');
    const category = rollback.indexOf('DELETE FROM "category"');
    expect(interests).toBeGreaterThan(-1);
    expect(category).toBeGreaterThan(interests);
    expect(rollback).toContain(`('${ID}', '${SLUG}')`);
    for (const table of ["lot_categories", "sale_categories", "artist_categories"]) {
      expect(rollback).toContain(`NOT EXISTS (SELECT 1 FROM "${table}"`);
    }
  });
});
