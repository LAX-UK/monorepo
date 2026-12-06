import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { identityLifecycleOutbox } from "@auction/identity-db/schema";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(join(__dirname, "../drizzle", name), "utf8");
const TAG = "0430_lax_auctions_joined_outbox_index";
const INDEX = "identity_lifecycle_outbox_user_lax_auctions_joined_uid";
const migration = read(`${TAG}.sql`);
const rollback = read("0430_rollback.sql");
const online = read(`online/${TAG}.sql`);
const journal = JSON.parse(read("meta/_journal.json")) as {
  entries: { idx: number; tag: string; when: number }[];
};
/** The statements, without the explanatory comments. */
const statements = migration.replace(/^--.*$/gm, "");

describe("migration 0430 lax auctions joined outbox index", () => {
  it("is journalled once, after the entry before it, and the rollback clears its ledger row", () => {
    const at = journal.entries.findIndex((e) => e.tag === TAG);
    const entry = journal.entries[at];
    const previous = journal.entries[at - 1];
    expect(journal.entries.filter((e) => e.tag === TAG)).toHaveLength(1);
    expect(entry?.idx).toBeGreaterThan(previous?.idx ?? Number.POSITIVE_INFINITY);
    expect(entry?.when).toBeGreaterThan(previous?.when ?? Number.POSITIVE_INFINITY);
    expect(rollback).toContain(
      `DELETE FROM drizzle.__drizzle_migrations WHERE created_at = ${entry?.when};`,
    );
  });

  it("only adds its index, idempotently, under the lock timeout, and never deletes rows", () => {
    expect(migration).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(statements).not.toMatch(/\bCONCURRENTLY\b/);
    expect(statements).not.toMatch(/^\s*(DROP|ALTER|UPDATE|DELETE|INSERT|GRANT|REVOKE)\b/im);
    expect(statements.match(/CREATE UNIQUE INDEX IF NOT EXISTS/g)).toHaveLength(1);
    expect(statements).toContain(`"${INDEX}"`);
  });

  it("stops on a duplicate event instead of deleting one", () => {
    expect(statements).toContain("HAVING count(*) > 1");
    expect(statements).toContain("user.lax_auctions_joined");
    expect(statements).toContain("ERRCODE = 'unique_violation'");
  });

  it("refuses an INVALID index left by a failed concurrent build", () => {
    expect(statements).toContain("NOT i.indisvalid");
    expect(statements).toContain(`to_regclass('public.${INDEX}')`);
  });

  it("is built online first, by the declaration the runbook describes", () => {
    expect(migration).toContain("docs/runbooks/online-index-builds.md");
    expect(online).toContain(`CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "${INDEX}"`);
    expect(online).toContain('("aggregate_type", "aggregate_id")');
    expect(online).toContain("WHERE event_type = 'user.lax_auctions_joined'");
  });

  it("has a rollback that drops only its index and its ledger row", () => {
    expect(rollback).toMatch(/^BEGIN;$/m);
    expect(rollback).toMatch(/^COMMIT;$/m);
    expect(rollback).toMatch(/^SET LOCAL lock_timeout = '5s';$/m);
    expect(rollback).toContain(`DROP INDEX IF EXISTS "${INDEX}"`);
    expect(rollback).toContain(`DROP INDEX CONCURRENTLY IF EXISTS "${INDEX}"`);
    expect(rollback.replace(/^--.*$/gm, "")).not.toMatch(/DROP TABLE|DROP COLUMN|ALTER TABLE/);
  });

  it("is declared in the Drizzle schema", () => {
    const names = getTableConfig(identityLifecycleOutbox).indexes.map((i) => i.config.name);
    expect(names).toContain(INDEX);
  });
});
