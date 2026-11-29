import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LATE_REGISTERED_FOLDER_MILLIS } from "./late-registered-migrations.js";
import { RELEASE_LINEAGE_ADOPTIONS } from "./release-lineage-mapping.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TAG = "0234a_atg_white_label_sale_link";
const bytes = readFileSync(join(__dirname, `../drizzle/${TAG}.sql`));
const rollback = readFileSync(join(__dirname, "../drizzle/0234a_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };

describe("migration 0234a atg white label sale link contract", () => {
  it("adds one nullable column, idempotently, and its rollback drops it", () => {
    const sql = bytes.toString("utf8");
    expect(sql).not.toMatch(/\bDROP\b|NOT NULL|DEFAULT/);
    expect([...sql.matchAll(/ADD COLUMN IF NOT EXISTS "(\w+)"/g)].map((m) => m[1])).toEqual([
      "white_label_url",
    ]);
    expect(rollback).toContain('DROP COLUMN IF EXISTS "white_label_url"');
  });

  it("is byte-identical to release 0136 so production's ledger hash matches", () => {
    const mapping = RELEASE_LINEAGE_ADOPTIONS.find(
      (candidate) => candidate.releaseTag === "0136_atg_white_label_sale_link",
    );
    expect(mapping?.mainTag).toBe(TAG);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(mapping?.sha256);
  });

  it("follows 0234 in the journal at release's stamp, as a late-registered migration", () => {
    const tags = journal.entries.map((e) => e.tag);
    const at = tags.indexOf(TAG);
    expect(tags[at - 1]).toBe("0234_atg_sale_settings");
    expect(tags[at + 1]).toBe("0235_bid_last_acting_account");
    expect(journal.entries[at]?.when).toBe(1795593720000);
    expect(LATE_REGISTERED_FOLDER_MILLIS.has(1795593720000)).toBe(true);
  });
});
