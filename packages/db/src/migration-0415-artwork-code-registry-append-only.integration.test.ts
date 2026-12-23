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
 * Runs as the owner (the role the triggers guard against beyond the grants) against a database
 * migrated to the head. Each test runs in a transaction that is always rolled back.
 */
describe.skipIf(!migrationUrl)(
  "migration 0415 code registries append-only (Postgres)",
  { timeout: 30_000 },
  () => {
    let client: pg.Client;

    beforeAll(async () => {
      client = new pg.Client(buildPgConnectionConfig(migrationUrl as string));
      await client.connect();
    });

    afterAll(async () => {
      await client.end();
    });

    beforeEach(async () => {
      await client.query("BEGIN");
      await client.query(
        `insert into artwork_code_registry_artist (code, zoho_artist_id, name, added_by, added_at)
           values ('QJX', 'za-0415', 'Artist', 'staff:t', now())`,
      );
      await client.query(
        `insert into artwork_code_registry_collection (artist_code, code, name, added_by, added_at)
           values ('QJX', 'QJ1', 'Collection', 'staff:t', now())`,
      );
      await client.query(
        `insert into artwork_code_registry_maker (code, name, added_by, added_at)
           values ('QJ2', 'Maker', 'staff:t', now())`,
      );
    });

    afterEach(async () => {
      await client.query("ROLLBACK");
    });

    async function refused(statement: string): Promise<string> {
      await client.query("SAVEPOINT probe");
      try {
        await client.query(statement);
        return "allowed";
      } catch (error) {
        const { code, message } = error as { code?: string; message: string };
        return `${code}: ${message}`;
      } finally {
        await client.query("ROLLBACK TO SAVEPOINT probe");
      }
    }

    it("refuses the owner a rename, a removal or a truncate of any entry", async () => {
      for (const [table, where] of [
        ["artwork_code_registry_artist", "code = 'QJX'"],
        ["artwork_code_registry_collection", "code = 'QJ1'"],
        ["artwork_code_registry_maker", "code = 'QJ2'"],
      ] as const) {
        expect(await refused(`update ${table} set name = 'Renamed' where ${where}`)).toMatch(
          new RegExp(`^23001: ${table} is append-only.*\\(UPDATE refused\\)`),
        );
        expect(await refused(`delete from ${table} where ${where}`)).toMatch(
          /^23001: .*\(DELETE refused\)/,
        );
        expect(await refused(`truncate ${table} cascade`)).toMatch(
          /^23001: .*\(TRUNCATE refused\)/,
        );
      }
    });

    it("still lets a new code be added", async () => {
      expect(
        await refused(
          `insert into artwork_code_registry_maker (code, name, added_by, added_at)
             values ('QJ3', 'Another', 'staff:t', now())`,
        ),
      ).toBe("allowed");
    });

    it("rolls back to no guard, keeping the codes, and applies again", async () => {
      await client.query(script("0415_rollback.sql").replace(/^DELETE FROM drizzle.*$/m, ""));
      expect(
        await refused("update artwork_code_registry_maker set name = 'X' where code = 'QJ2'"),
      ).toBe("allowed");
      const kept = await client.query(
        "select 1 from artwork_code_registry_artist where code = 'QJX'",
      );
      expect(kept.rowCount).toBe(1);
      await client.query(script("0415_artwork_code_registry_append_only.sql"));
      expect(await refused("delete from artwork_code_registry_maker where code = 'QJ2'")).toMatch(
        /^23001/,
      );
    });
  },
);
