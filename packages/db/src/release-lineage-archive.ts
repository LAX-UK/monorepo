import type pg from "pg";
import { type RequiredObject, correctionTransition } from "./release-lineage-mapping.js";
import type {
  AppliedCorrectionRow,
  ArchivedReleaseRow,
  CorrectionToApply,
  LedgerRow,
  ReleaseRowToArchive,
} from "./release-lineage-normalisation.js";
import type {
  NormalisationMode,
  ReleaseLineageLedger,
  ReleaseLineageUnitOfWork,
} from "./release-lineage-normaliser.js";

/** Postgres adapter for the migration ledger and the release lineage archive. */

export const MIGRATION_LEDGER_TABLE = `"drizzle"."__drizzle_migrations"`;
export const RELEASE_LINEAGE_ARCHIVE_TABLE = `"drizzle"."__release_lineage_archive"`;

export const RELEASE_LINEAGE_CORRECTIONS_TABLE = `"drizzle"."__release_lineage_corrections"`;

const APPLY_LOCK_TIMEOUT = "10s";

/**
 * Archived release rows; none when the archive was never created (every non-production
 * database). Probes with `to_regclass` rather than catching "undefined table", which would
 * abort the caller's transaction.
 */
export async function readArchivedReleaseRows(
  client: pg.ClientBase,
): Promise<ArchivedReleaseRow[]> {
  const probe = await client.query<{ present: boolean }>(
    "select to_regclass($1) is not null as present",
    [RELEASE_LINEAGE_ARCHIVE_TABLE],
  );
  if (!probe.rows[0]?.present) return [];
  const result = await client.query<{ hash: string; created_at: string; release_tag: string }>(
    `select hash, created_at, release_tag from ${RELEASE_LINEAGE_ARCHIVE_TABLE} order by created_at`,
  );
  return result.rows.map((row) => ({
    hash: row.hash,
    createdAt: Number(row.created_at),
    releaseTag: row.release_tag,
  }));
}

/** Corrections applied so far; none when the table was never created. */
async function readAppliedCorrections(client: pg.ClientBase): Promise<AppliedCorrectionRow[]> {
  const probe = await client.query<{ present: boolean }>(
    "select to_regclass($1) is not null as present",
    [RELEASE_LINEAGE_CORRECTIONS_TABLE],
  );
  if (!probe.rows[0]?.present) return [];
  const result = await client.query<{
    tag: string;
    kind: AppliedCorrectionRow["kind"];
    original_created_at: string | null;
    original_hash: string | null;
    new_created_at: string;
    new_hash: string;
  }>(
    `select tag, kind, original_created_at, original_hash, new_created_at, new_hash
       from ${RELEASE_LINEAGE_CORRECTIONS_TABLE} order by new_created_at`,
  );
  return result.rows.map((row) => ({
    tag: row.tag,
    kind: row.kind,
    originalCreatedAt: row.original_created_at == null ? null : Number(row.original_created_at),
    originalHash: row.original_hash,
    newCreatedAt: Number(row.new_created_at),
    newHash: row.new_hash,
  }));
}

/** Catalog lookups in the `public` schema, by name. */
const OBJECT_EXISTS_SQL: Record<RequiredObject["kind"], string> = {
  table: `select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname = $1 and c.relkind in ('r', 'p')`,
  index: `select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname = $1 and c.relkind in ('i', 'I')`,
  constraint: `select 1 from pg_constraint con
                 join pg_class c on c.oid = con.conrelid
                 join pg_namespace n on n.oid = c.relnamespace
                where n.nspname = 'public' and c.relname = $2 and con.conname = $1
                  and con.contype = $3`,
};

/** `pg_constraint.contype` for each constraint type a correction may require. */
const CONSTRAINT_TYPE_CODE = { check: "c", "foreign-key": "f" } as const;

class PgReleaseLineageLedger implements ReleaseLineageLedger {
  constructor(private readonly client: pg.ClientBase) {}

  async readLedger(): Promise<LedgerRow[]> {
    const result = await this.client.query<{
      id: number;
      hash: string;
      created_at: string | null;
    }>(`select id, hash, created_at from ${MIGRATION_LEDGER_TABLE} order by created_at, id`);
    return result.rows.map((row) => {
      if (row.created_at == null) {
        throw new Error(`Ledger row ${row.id} has no created_at; review it by hand`);
      }
      return { id: row.id, hash: row.hash, createdAt: Number(row.created_at) };
    });
  }

  readArchive(): Promise<ArchivedReleaseRow[]> {
    return readArchivedReleaseRows(this.client);
  }

  readAppliedCorrections(): Promise<AppliedCorrectionRow[]> {
    return readAppliedCorrections(this.client);
  }

  async readExistingObjects(objects: readonly RequiredObject[]): Promise<RequiredObject[]> {
    const existing: RequiredObject[] = [];
    for (const object of objects) {
      const params =
        object.kind === "constraint"
          ? [object.name, object.table, CONSTRAINT_TYPE_CODE[object.type]]
          : [object.name];
      const result = await this.client.query(OBJECT_EXISTS_SQL[object.kind], params);
      if ((result.rowCount ?? 0) > 0) existing.push(object);
    }
    return existing;
  }

  /**
   * Every original ledger row is kept in the corrections table before it changes, so the
   * correction can be undone: move `original_*` back onto `ledger_id`, or delete the row a
   * `record` inserted.
   */
  async correct(corrections: readonly CorrectionToApply[], releaseHead: string): Promise<void> {
    await this.client.query(
      `create table if not exists ${RELEASE_LINEAGE_CORRECTIONS_TABLE} (
        tag text primary key,
        kind text not null check (kind in ('restamp', 'rehash', 'record')),
        original_created_at bigint,
        original_hash text,
        new_created_at bigint not null,
        new_hash text not null,
        release_head text not null,
        ledger_id integer not null,
        applied_at timestamptz not null default now()
      )`,
    );
    for (const { ledgerId, correction } of corrections) {
      const t = correctionTransition(correction);
      const writtenId =
        ledgerId === null
          ? await this.insertLedgerRow(correction.tag, t.newCreatedAt, t.newHash)
          : await this.updateLedgerRow(correction.tag, ledgerId, t);
      await this.client.query(
        `insert into ${RELEASE_LINEAGE_CORRECTIONS_TABLE}
           (tag, kind, original_created_at, original_hash, new_created_at, new_hash, release_head, ledger_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          correction.tag,
          correction.kind,
          t.originalCreatedAt,
          t.originalHash,
          t.newCreatedAt,
          t.newHash,
          releaseHead,
          writtenId,
        ],
      );
    }
  }

  private async insertLedgerRow(tag: string, createdAt: number, hash: string): Promise<number> {
    const inserted = await this.client.query<{ id: number }>(
      `insert into ${MIGRATION_LEDGER_TABLE} (hash, created_at) values ($1, $2) returning id`,
      [hash, createdAt],
    );
    if (inserted.rowCount !== 1 || !inserted.rows[0]) {
      throw new Error(
        `Expected to record ${tag} once but inserted ${inserted.rowCount ?? 0}; rolled back`,
      );
    }
    return inserted.rows[0].id;
  }

  private async updateLedgerRow(
    tag: string,
    ledgerId: number,
    t: ReturnType<typeof correctionTransition>,
  ): Promise<number> {
    const updated = await this.client.query(
      `update ${MIGRATION_LEDGER_TABLE} set created_at = $1, hash = $2
        where id = $3 and created_at = $4 and hash = $5`,
      [t.newCreatedAt, t.newHash, ledgerId, t.originalCreatedAt, t.originalHash],
    );
    if (updated.rowCount !== 1) {
      throw new Error(
        `Expected to correct ${tag} once but updated ${updated.rowCount ?? 0}; rolled back`,
      );
    }
    return ledgerId;
  }

  async archive(rows: readonly ReleaseRowToArchive[], releaseHead: string): Promise<void> {
    await this.client.query(
      `create table if not exists ${RELEASE_LINEAGE_ARCHIVE_TABLE} (
        created_at bigint primary key,
        hash text not null,
        release_tag text not null,
        disposition text not null check (disposition in ('adopt', 'archive-only')),
        main_tag text,
        release_head text not null,
        ledger_id integer not null,
        archived_at timestamptz not null default now()
      )`,
    );
    for (const { ledgerId, row } of rows) {
      await this.client.query(
        `insert into ${RELEASE_LINEAGE_ARCHIVE_TABLE}
           (created_at, hash, release_tag, disposition, main_tag, release_head, ledger_id)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [
          row.releaseWhen,
          row.sha256,
          row.releaseTag,
          row.disposition.kind,
          row.disposition.kind === "adopt" ? row.disposition.mainTag : null,
          releaseHead,
          ledgerId,
        ],
      );
    }
    const ids = rows.map((entry) => entry.ledgerId);
    const deleted = await this.client.query(
      `delete from ${MIGRATION_LEDGER_TABLE} where id = any($1::int[])`,
      [ids],
    );
    if (deleted.rowCount !== ids.length) {
      throw new Error(
        `Expected to move ${ids.length} ledger rows but removed ${deleted.rowCount ?? 0}; rolled back`,
      );
    }
  }
}

/** One transaction per run on a dedicated client: read-only for a dry run, locked for an apply. */
export class PgReleaseLineageUnitOfWork implements ReleaseLineageUnitOfWork {
  constructor(private readonly client: pg.ClientBase) {}

  async run<T>(
    mode: NormalisationMode,
    work: (ledger: ReleaseLineageLedger) => Promise<T>,
  ): Promise<T> {
    await this.client.query(mode === "apply" ? "begin" : "begin transaction read only");
    try {
      if (mode === "apply") {
        await this.client.query(`set local lock_timeout = '${APPLY_LOCK_TIMEOUT}'`);
        // Blocks a concurrent migrate run from reading or writing the ledger mid-normalisation.
        await this.client.query(`lock table ${MIGRATION_LEDGER_TABLE} in access exclusive mode`);
      }
      const result = await work(new PgReleaseLineageLedger(this.client));
      await this.client.query(mode === "apply" ? "commit" : "rollback");
      return result;
    } catch (error) {
      await this.client.query("rollback").catch(() => {});
      throw error;
    }
  }
}
