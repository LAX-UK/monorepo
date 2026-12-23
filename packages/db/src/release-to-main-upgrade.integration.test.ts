import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { readJournalMigrations, runMigrationsPerTransaction } from "./migrate-runner.js";
import { PgReleaseLineageUnitOfWork } from "./release-lineage-archive.js";
import {
  APPROVED_RELEASE_HEAD,
  APPROVED_RELEASE_ROWS,
  PRODUCTION_LEDGER_CORRECTIONS,
  RELEASE_LINEAGE_ADOPTIONS,
  RELEASE_LINEAGE_BASELINE,
  correctionTransition,
} from "./release-lineage-mapping.js";
import { ReleaseLineageRefusal } from "./release-lineage-normalisation.js";
import { type NormalisationMode, normaliseReleaseLineage } from "./release-lineage-normaliser.js";
import { buildPgConnectionConfig } from "./ssl.js";
import { PRODUCTION_LEDGER_2026_11_30 } from "./testing/production-ledger-2026-11-30.js";
import { buildProductionDatabase } from "./testing/production-ledger-fixture.js";
import { migrationTestDatabaseUrl, withTemporaryDatabase } from "./testing/temporary-database.js";

/**
 * Promotion of main onto production's release-lineage database, end to end: production's real
 * ledger (134 rows, read 30 Nov 2026) over main's schema, normalisation, then the real
 * `migrate-prod.js` entrypoint at `head`.
 * CI builds @auction/db before tests, so `dist/migrate-prod.js` is the shipped artefact.
 */

const run = promisify(execFile);
const PACKAGE_ROOT = resolve(import.meta.dirname, "..");
const MIGRATE_PROD_JS = resolve(PACKAGE_ROOT, "dist/migrate-prod.js");
const NORMALISE_CLI = resolve(PACKAGE_ROOT, "src/scripts/normalise-release-lineage.ts");
const journal = readJournalMigrations();
const JOURNAL_HEAD = journal.at(-1)?.folderMillis;
/** Main's ledger through the baseline: what normalisation must leave behind. */
const MAIN_THROUGH_BASELINE = journal
  .filter((m) => m.folderMillis <= RELEASE_LINEAGE_BASELINE.when)
  .map((m) => ({ hash: m.hash, created_at: String(m.folderMillis) }));
const PRODUCTION_LEDGER = PRODUCTION_LEDGER_2026_11_30.map(([createdAt, hash]) => ({
  hash,
  created_at: String(createdAt),
})).sort((a, b) => Number(a.created_at) - Number(b.created_at));

type LedgerRow = { hash: string; created_at: string };

async function readLedger(pool: pg.Pool): Promise<LedgerRow[]> {
  const result = await pool.query<LedgerRow>(
    "SELECT hash, created_at::text FROM drizzle.__drizzle_migrations ORDER BY created_at",
  );
  return result.rows;
}

async function archiveExists(pool: pg.Pool): Promise<boolean> {
  const result = await pool.query<{ present: boolean }>(
    "SELECT to_regclass('drizzle.__release_lineage_archive') IS NOT NULL AS present",
  );
  return result.rows[0]?.present ?? false;
}

async function correctionsTableExists(pool: pg.Pool): Promise<boolean> {
  const result = await pool.query<{ present: boolean }>(
    "SELECT to_regclass('drizzle.__release_lineage_corrections') IS NOT NULL AS present",
  );
  return result.rows[0]?.present ?? false;
}

async function normalise(databaseUrl: string, mode: NormalisationMode) {
  const client = new pg.Client(buildPgConnectionConfig(databaseUrl));
  await client.connect();
  try {
    return await normaliseReleaseLineage({
      unitOfWork: new PgReleaseLineageUnitOfWork(client),
      journal,
      releaseHead: APPROVED_RELEASE_HEAD,
      mode,
    });
  } finally {
    await client.end();
  }
}

async function migrateProd(databaseUrl: string, through: string) {
  if (!existsSync(MIGRATE_PROD_JS)) {
    throw new Error("Build @auction/db first: pnpm --filter @auction/db build");
  }
  return run(process.execPath, [MIGRATE_PROD_JS], {
    cwd: PACKAGE_ROOT,
    env: { ...process.env, DATABASE_URL_OWNER: databaseUrl, PRODUCTION_MIGRATION_THROUGH: through },
  });
}

/** Tables, columns, constraints, indexes, triggers, functions and enums outside `drizzle`. */
async function describeSchema(pool: pg.Pool): Promise<string[]> {
  const result = await pool.query<{ item: string }>(
    `SELECT 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || udt_name
              || ' nullable=' || is_nullable || ' default=' || coalesce(column_default, '') AS item
       FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema', 'drizzle')
     UNION ALL
     SELECT 'constraint ' || n.nspname || '.' || c.relname || '.' || con.conname || ' '
              || pg_get_constraintdef(con.oid)
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema', 'drizzle')
     UNION ALL
     SELECT 'index ' || schemaname || '.' || indexname || ' ' || indexdef
       FROM pg_indexes
      WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'drizzle')
     UNION ALL
     SELECT 'trigger ' || event_object_table || '.' || trigger_name || ' ' || event_manipulation
              || ' ' || action_statement
       FROM information_schema.triggers
     UNION ALL
     SELECT 'function ' || n.nspname || '.' || p.proname || ' ' || md5(pg_get_functiondef(p.oid))
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND p.prokind IN ('f', 'p')
     UNION ALL
     SELECT 'enum ' || t.typname || ' ' || string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder)
       FROM pg_type t
       JOIN pg_enum e ON e.enumtypid = t.oid
      GROUP BY t.typname`,
  );
  return result.rows.map((row) => row.item).sort();
}

async function readCategorySlugs(pool: pg.Pool): Promise<string[]> {
  const result = await pool.query<{ slug: string }>("SELECT slug FROM category ORDER BY slug");
  return result.rows.map((row) => row.slug);
}

/** Main's own fresh database at head, for comparison. */
async function cleanMainState(): Promise<{ schema: string[]; categories: string[] }> {
  let state: { schema: string[]; categories: string[] } | undefined;
  await withTemporaryDatabase(async (pool) => {
    await runMigrationsPerTransaction(pool);
    state = { schema: await describeSchema(pool), categories: await readCategorySlugs(pool) };
  });
  if (!state) throw new Error("Clean main database was not built");
  return state;
}

const EARLY_BUYER = "release-early-buyer";
const AUGUST_BUYER = "release-august-buyer";
const ONBOARDED_BUYER = "release-onboarded-buyer";
const ONBOARDED_AT = new Date("2026-09-01T10:00:00.000Z");

async function insertBuyer(pool: pg.Pool, id: string, createdAt: string): Promise<void> {
  await pool.query(
    `INSERT INTO public."user" ("id", "name", "email", "email_verified", "created_at", "updated_at")
     VALUES ($1, $1, $1 || '@example.test', true, $2, $2)`,
    [id, createdAt],
  );
}

/**
 * Production data the release migrations saw: a buyer from before release 0129 (which marks
 * existing buyers as onboarded), then buyers who registered afterwards, one still to choose
 * interests and one who finished.
 */
async function buildProductionWithBuyers(pool: pg.Pool): Promise<void> {
  await buildProductionDatabase(pool, {
    atBaseline: (baseline) => insertBuyer(baseline, EARLY_BUYER, "2026-07-01T09:00:00Z"),
  });
  await insertBuyer(pool, AUGUST_BUYER, "2026-08-15T09:00:00Z");
  await insertBuyer(pool, ONBOARDED_BUYER, "2026-08-20T09:00:00Z");
  await pool.query(
    `UPDATE public."user" SET "category_interests_onboarding_completed_at" = $2 WHERE "id" = $1`,
    [ONBOARDED_BUYER, ONBOARDED_AT],
  );
}

async function readOnboardingCompletion(pool: pg.Pool): Promise<Record<string, Date | null>> {
  const result = await pool.query<{ user_id: string; completed_at: Date | null }>(
    `SELECT "user_id", "category_interests_onboarding_completed_at" AS completed_at
       FROM public.bid_user_profile
      WHERE "user_id" = ANY($1::text[])`,
    [[EARLY_BUYER, AUGUST_BUYER, ONBOARDED_BUYER]],
  );
  return Object.fromEntries(result.rows.map((row) => [row.user_id, row.completed_at]));
}

describe.skipIf(!migrationTestDatabaseUrl)(
  "promoting main onto the production release lineage",
  { timeout: 180_000 },
  () => {
    it("normalises a ledger at the release head and migrate-prod.js head brings it to main's head without re-running adopted SQL", async () => {
      const clean = await cleanMainState();

      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionWithBuyers(pool);
        const atReleaseHead = await readLedger(pool);
        expect(atReleaseHead).toEqual(PRODUCTION_LEDGER);
        expect(atReleaseHead).toHaveLength(134);
        expect(atReleaseHead.slice(-APPROVED_RELEASE_ROWS.length)).toEqual(
          APPROVED_RELEASE_ROWS.map((row) => ({
            hash: row.sha256,
            created_at: String(row.releaseWhen),
          })),
        );

        // Main's runner refuses production's ledger until it is normalised.
        await expect(migrateProd(databaseUrl, "head")).rejects.toMatchObject({
          stderr: expect.stringMatching(/Migration history (is missing|diverged at) \d+/),
        });

        // Dry run through the CLI: reports the plan, writes nothing.
        const dryRun = await run(
          process.execPath,
          ["--import", "tsx", NORMALISE_CLI, `--release-head=${APPROVED_RELEASE_HEAD}`],
          { cwd: PACKAGE_ROOT, env: { ...process.env, DATABASE_URL_OWNER: databaseUrl } },
        );
        expect(dryRun.stdout).toContain(
          `Will archive ${APPROVED_RELEASE_ROWS.length} release rows`,
        );
        expect(dryRun.stdout).toContain(
          `Will correct ${PRODUCTION_LEDGER_CORRECTIONS.length} ledger rows`,
        );
        for (const correction of PRODUCTION_LEDGER_CORRECTIONS) {
          expect(dryRun.stdout).toContain(`${correction.kind} ${correction.tag}`);
        }
        expect(dryRun.stdout).toContain("Dry run: nothing was written");
        expect(await readLedger(pool)).toEqual(atReleaseHead);
        expect(await archiveExists(pool)).toBe(false);
        expect(await correctionsTableExists(pool)).toBe(false);

        const applied = await normalise(databaseUrl, "apply");
        expect(applied).toMatchObject({ wrote: true, plan: { status: "normalise" } });
        const normalised = await readLedger(pool);
        expect(normalised).toEqual(MAIN_THROUGH_BASELINE);
        expect(normalised.at(-1)?.created_at).toBe(String(RELEASE_LINEAGE_BASELINE.when));
        const corrections = await pool.query(
          `SELECT tag, kind, original_created_at::text, original_hash, new_created_at::text,
                  new_hash, release_head
             FROM drizzle.__release_lineage_corrections ORDER BY new_created_at`,
        );
        expect(corrections.rows).toEqual(
          PRODUCTION_LEDGER_CORRECTIONS.map((correction) => {
            const t = correctionTransition(correction);
            return {
              tag: correction.tag,
              kind: correction.kind,
              original_created_at:
                t.originalCreatedAt === null ? null : String(t.originalCreatedAt),
              original_hash: t.originalHash,
              new_created_at: String(t.newCreatedAt),
              new_hash: t.newHash,
              release_head: APPROVED_RELEASE_HEAD,
            };
          }).sort((a, b) => Number(a.new_created_at) - Number(b.new_created_at)),
        );
        const archived = await pool.query(
          `SELECT created_at::text, hash, release_tag, disposition, main_tag, release_head
             FROM drizzle.__release_lineage_archive ORDER BY created_at`,
        );
        expect(archived.rows).toEqual(
          APPROVED_RELEASE_ROWS.map((row) => ({
            created_at: String(row.releaseWhen),
            hash: row.sha256,
            release_tag: row.releaseTag,
            disposition: row.disposition.kind,
            main_tag: row.disposition.kind === "adopt" ? row.disposition.mainTag : null,
            release_head: APPROVED_RELEASE_HEAD,
          })),
        );

        // Idempotent: a second run sees the work done and changes nothing.
        expect(await normalise(databaseUrl, "apply")).toMatchObject({
          wrote: false,
          plan: { status: "already-normalised", mainRowsAboveBaseline: 0 },
        });
        expect(await readLedger(pool)).toEqual(normalised);

        const migrated = await migrateProd(databaseUrl, "head");
        expect(migrated.stdout).toContain("Production migration ceiling: head");
        const adoptedLines = migrated.stdout
          .split("\n")
          .filter((line) => line.startsWith("Adopted "));
        expect(adoptedLines.map((line) => line.split(" ")[1]).sort()).toEqual(
          RELEASE_LINEAGE_ADOPTIONS.map((a) => a.mainTag).sort(),
        );

        const final = await readLedger(pool);
        expect(final).toEqual(
          journal.map((m) => ({ hash: m.hash, created_at: String(m.folderMillis) })),
        );
        expect(Number(final.at(-1)?.created_at)).toBe(JOURNAL_HEAD);

        // Main 0137's backfill did not run again: the August buyer still has interests to choose.
        const completion = await readOnboardingCompletion(pool);
        expect(completion[AUGUST_BUYER]).toBeNull();
        expect(completion[ONBOARDED_BUYER]).toEqual(ONBOARDED_AT);
        expect(completion[EARLY_BUYER]).toBeInstanceOf(Date);

        // Release 0135's projector cursor survives; main reads the same row.
        const projector = await pool.query(
          `SELECT last_processed_event_id::text AS cursor FROM projector_state
            WHERE projector_name = 'payment_refund_notify'`,
        );
        expect(projector.rows).toEqual([{ cursor: "0" }]);

        // Same schema and reference data as a database main built from scratch.
        expect(await describeSchema(pool)).toEqual(clean.schema);
        expect(await readCategorySlugs(pool)).toEqual(clean.categories);

        // Re-running either step afterwards is a no-op.
        expect(await normalise(databaseUrl, "apply")).toMatchObject({
          wrote: false,
          plan: {
            status: "already-normalised",
            mainRowsAboveBaseline: journal.length - MAIN_THROUGH_BASELINE.length,
          },
        });
        const again = await migrateProd(databaseUrl, "head");
        expect(again.stdout).not.toContain("Adopted ");
        expect(await readLedger(pool)).toEqual(final);
      });
    });

    it("moving the originals back restores production's ledger exactly, and normalising again works", async () => {
      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionDatabase(pool);
        const before = await readLedger(pool);
        await normalise(databaseUrl, "apply");
        expect(await readLedger(pool)).toEqual(MAIN_THROUGH_BASELINE);

        // The documented rollback (docs/design/bid-production-cutover.md).
        await pool.query(
          `UPDATE drizzle.__drizzle_migrations l
              SET created_at = c.original_created_at, hash = c.original_hash
             FROM drizzle.__release_lineage_corrections c
            WHERE l.id = c.ledger_id AND c.kind IN ('restamp', 'rehash')`,
        );
        await pool.query(
          `DELETE FROM drizzle.__drizzle_migrations
            WHERE id IN (SELECT ledger_id FROM drizzle.__release_lineage_corrections
                          WHERE kind = 'record')`,
        );
        await pool.query(
          `INSERT INTO drizzle.__drizzle_migrations (id, hash, created_at)
           SELECT ledger_id, hash, created_at FROM drizzle.__release_lineage_archive`,
        );
        await pool.query("DROP TABLE drizzle.__release_lineage_corrections");
        await pool.query("DROP TABLE drizzle.__release_lineage_archive");
        expect(await readLedger(pool)).toEqual(before);

        expect(await normalise(databaseUrl, "apply")).toMatchObject({
          wrote: true,
          plan: { status: "normalise" },
        });
        expect(await readLedger(pool)).toEqual(MAIN_THROUGH_BASELINE);
      });
    });

    it("refuses a ledger with one correction already applied and writes nothing", async () => {
      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionDatabase(pool);
        await pool.query(
          "UPDATE drizzle.__drizzle_migrations SET created_at = 1782450000000 WHERE created_at = 1782500000000",
        );
        const before = await readLedger(pool);

        await expect(normalise(databaseUrl, "apply")).rejects.toThrow(
          /does not hold the approved production row for 0069_kyc_veriff/,
        );
        expect(await readLedger(pool)).toEqual(before);
        expect(await archiveExists(pool)).toBe(false);
        expect(await correctionsTableExists(pool)).toBe(false);
      });
    });

    it("refuses a record correction whose objects are missing and writes nothing", async () => {
      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionDatabase(pool);
        await pool.query("DROP INDEX public.saved_search_user_id_idx");
        const before = await readLedger(pool);

        await expect(normalise(databaseUrl, "apply")).rejects.toThrow(
          /0077_saved_search has no ledger row and its objects are missing \(index:saved_search_user_id_idx\)/,
        );
        expect(await readLedger(pool)).toEqual(before);
        expect(await correctionsTableExists(pool)).toBe(false);
      });
    });

    it("refuses a ledger with an unknown extra row and writes nothing", async () => {
      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionDatabase(pool);
        await pool.query(
          'INSERT INTO drizzle.__drizzle_migrations ("hash", "created_at") VALUES ($1, $2)',
          ["a".repeat(64), 1795593780000],
        );
        const before = await readLedger(pool);

        for (const mode of ["dry-run", "apply"] as const) {
          await expect(normalise(databaseUrl, mode)).rejects.toThrow(ReleaseLineageRefusal);
          await expect(normalise(databaseUrl, mode)).rejects.toThrow(
            /Unknown ledger row at 1795593780000/,
          );
        }
        expect(await readLedger(pool)).toEqual(before);
        expect(await archiveExists(pool)).toBe(false);
      });
    });

    it("refuses a release row whose hash changed and writes nothing", async () => {
      await withTemporaryDatabase(async (pool, databaseUrl) => {
        await buildProductionDatabase(pool);
        await pool.query(
          "UPDATE drizzle.__drizzle_migrations SET hash = $1 WHERE created_at = 1788000005000",
          ["b".repeat(64)],
        );
        const before = await readLedger(pool);

        await expect(normalise(databaseUrl, "apply")).rejects.toThrow(
          /Ledger row 1788000005000 holds b{64}, not the approved 0129_user_category_interests hash/,
        );
        expect(await readLedger(pool)).toEqual(before);
        expect(await archiveExists(pool)).toBe(false);
      });
    });
  },
);
