import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import {
  runMigrationsPerTransaction,
  runMigrationsPerTransactionThrough,
} from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const migration = readFileSync(join(__dirname, "../drizzle/0424_sale_paddle_ledger.sql"), "utf8");
const rollback = readFileSync(join(__dirname, "../drizzle/0424_rollback.sql"), "utf8");
/** The journal time of 0423, the migration before 0424. */
const THROUGH_0423 = 1814788800000;
const WHEN_0424 = 1814875200000;

type Sale = { saleId: string; entityId: string; userIds: string[] };

async function seedSale(pool: pg.Pool, bidders = 3): Promise<Sale> {
  const entityId = randomUUID();
  const saleId = randomUUID();
  const userIds = Array.from({ length: bidders }, () => `m0424-${randomUUID()}`);
  for (const id of userIds) {
    await pool.query(
      `insert into "user" (id, name, email, email_verified, created_at, updated_at)
       values ($1, $1, $2, true, now(), now())`,
      [id, `${id}@integration.test`],
    );
  }
  await pool.query(
    `insert into legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
     values ($1, 'Org', 'organisation', 'gallery', $2, 'approved')`,
    [entityId, userIds[0]],
  );
  await pool.query(
    `insert into sale (id, title, start_time, end_time, created_by_legal_entity_id)
     values ($1, 'Sale', now() - interval '1 hour', now() + interval '1 day', $2)`,
    [saleId, entityId],
  );
  return { saleId, entityId, userIds };
}

async function register(
  pool: pg.Pool,
  sale: Sale,
  userId: string,
  paddleNumber: number | null,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into sale_registration (sale_id, user_id, buyer_legal_entity_id, status, paddle_number)
     values ($1, $2, $3, 'approved', $4) returning id`,
    [sale.saleId, userId, sale.entityId, paddleNumber],
  );
  return rows[0]?.id as string;
}

async function ledgerRows(pool: pg.Pool, saleId: string) {
  const { rows } = await pool.query<{
    paddle_number: number;
    registration_id: string | null;
    released_reason: string | null;
  }>(
    "select paddle_number, registration_id, released_reason from sale_paddle where sale_id = $1 order by 1",
    [saleId],
  );
  return rows;
}

async function ledgerEntries(pool: pg.Pool): Promise<number[]> {
  const { rows } = await pool.query<{ created_at: string }>(
    "select created_at from drizzle.__drizzle_migrations where created_at = $1",
    [WHEN_0424],
  );
  return rows.map((r) => Number(r.created_at));
}

async function rangeChecksValidated(pool: pg.Pool) {
  const { rows } = await pool.query<{ name: string; validated: boolean }>(
    `select conname as name, convalidated as validated from pg_constraint
      where conname in ('sale_paddle_number_check', 'sale_registration_paddle_number_range_check')
      order by conname`,
  );
  return rows;
}

/** The SQLSTATE a statement is refused with, so one refusal does not abort the next probe. */
async function refusedWith(pool: pg.Pool, text: string, values: unknown[]): Promise<string> {
  try {
    await pool.query(text, values);
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
  return "none";
}

describe.skipIf(!migrationUrl)("migration 0424 sale paddle ledger", { timeout: 180_000 }, () => {
  it("seeds the ledger from the paddles held now, once, and keeps registrations as they were", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0423);
      const sale = await seedSale(pool);
      const [a, b, c] = sale.userIds as [string, string, string];
      const regA = await register(pool, sale, a, 105);
      const regB = await register(pool, sale, b, 100);
      await register(pool, sale, c, null);

      await runMigrationsPerTransaction(pool);

      expect(await ledgerRows(pool, sale.saleId)).toEqual([
        { paddle_number: 100, registration_id: regB, released_reason: null },
        { paddle_number: 105, registration_id: regA, released_reason: null },
      ]);
      const origins = await pool.query<{ origin: string }>(
        "select distinct origin from sale_registration where sale_id = $1",
        [sale.saleId],
      );
      expect(origins.rows).toEqual([{ origin: "requested" }]);

      // Running the seed again, as a re-run of the migration would, changes nothing.
      const seed = migration.slice(migration.indexOf('INSERT INTO "sale_paddle"'));
      await pool.query(seed);
      expect(await ledgerRows(pool, sale.saleId)).toHaveLength(2);
    });
  });

  it("keeps a number held once in a sale, whoever asks and however it was given up", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const sale = await seedSale(pool);
      const [a, b] = sale.userIds as [string, string];
      const regA = await register(pool, sale, a, null);
      const regB = await register(pool, sale, b, null);
      const insert = (n: number, registration: string | null) =>
        pool.query(
          "insert into sale_paddle (sale_id, paddle_number, registration_id) values ($1, $2, $3)",
          [sale.saleId, n, registration],
        );

      await insert(150, regA);
      // The same number twice in a sale is refused: the primary key.
      expect(
        await refusedWith(
          pool,
          "insert into sale_paddle (sale_id, paddle_number) values ($1, $2)",
          [sale.saleId, 150],
        ),
      ).toBe("23505");
      // Another sale may use it.
      const other = await seedSale(pool, 1);
      await pool.query("insert into sale_paddle (sale_id, paddle_number) values ($1, 150)", [
        other.saleId,
      ]);
      // A registration holds one unreleased number at a time.
      expect(
        await refusedWith(
          pool,
          "insert into sale_paddle (sale_id, paddle_number, registration_id) values ($1, $2, $3)",
          [sale.saleId, 151, regA],
        ),
      ).toBe("23505");
      // Releasing keeps the row, and then the registration may hold another.
      await pool.query(
        "update sale_paddle set released_at = now(), released_reason = 'changed' where sale_id = $1 and paddle_number = 150",
        [sale.saleId],
      );
      await insert(151, regA);
      expect(
        await refusedWith(
          pool,
          "insert into sale_paddle (sale_id, paddle_number) values ($1, $2)",
          [sale.saleId, 150],
        ),
      ).toBe("23505");
      // A release needs its reason, and a reason needs its release.
      expect(
        await refusedWith(
          pool,
          "update sale_paddle set released_at = now() where sale_id = $1 and paddle_number = 151",
          [sale.saleId],
        ),
      ).toBe("23514");
      expect(
        await refusedWith(
          pool,
          "update sale_paddle set released_reason = 'changed' where sale_id = $1 and paddle_number = 151",
          [sale.saleId],
        ),
      ).toBe("23514");
      // A number must be positive.
      expect(
        await refusedWith(
          pool,
          "insert into sale_paddle (sale_id, paddle_number, registration_id) values ($1, 0, $2)",
          [sale.saleId, regB],
        ),
      ).toBe("23514");

      // Deleting the registration keeps the number counted as used, with no one attached.
      await pool.query("delete from sale_registration where id = $1", [regA]);
      expect(await ledgerRows(pool, sale.saleId)).toEqual([
        { paddle_number: 150, registration_id: null, released_reason: "changed" },
        { paddle_number: 151, registration_id: null, released_reason: null },
      ]);
      expect(
        await refusedWith(
          pool,
          "insert into sale_paddle (sale_id, paddle_number) values ($1, $2)",
          [sale.saleId, 151],
        ),
      ).toBe("23505");

      // Deleting the sale takes its ledger with it.
      await pool.query("delete from sale where id = $1", [sale.saleId]);
      expect(await ledgerRows(pool, sale.saleId)).toEqual([]);
    });
  });

  it("validates the paddle range when every number is inside it, and refuses numbers outside it", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0423);
      const sale = await seedSale(pool, 2);
      await register(pool, sale, sale.userIds[0] as string, 99999);
      await runMigrationsPerTransaction(pool);

      expect(await rangeChecksValidated(pool)).toEqual([
        { name: "sale_paddle_number_check", validated: true },
        { name: "sale_registration_paddle_number_range_check", validated: true },
      ]);
      const regB = await register(pool, sale, sale.userIds[1] as string, null);
      for (const n of [0, 100000, 2147483647]) {
        expect(
          await refusedWith(pool, "update sale_registration set paddle_number = $2 where id = $1", [
            regB,
            n,
          ]),
        ).toBe("23514");
        expect(
          await refusedWith(
            pool,
            "insert into sale_paddle (sale_id, paddle_number) values ($1, $2)",
            [sale.saleId, n],
          ),
        ).toBe("23514");
      }
    });
  });

  it("leaves the range check NOT VALID, and still migrates, when a registration already holds a number outside it", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0423);
      const sale = await seedSale(pool, 3);
      const [a, b, c] = sale.userIds as [string, string, string];
      const outside = await register(pool, sale, a, 250000);
      await register(pool, sale, b, 105);

      await runMigrationsPerTransaction(pool);

      expect(await ledgerEntries(pool)).toEqual([WHEN_0424]);
      const checks = await rangeChecksValidated(pool);
      expect(checks.find((c) => c.name === "sale_registration_paddle_number_range_check")).toEqual({
        name: "sale_registration_paddle_number_range_check",
        validated: false,
      });
      // The number outside the range is kept as it was, and recorded in the ledger as it is.
      expect((await ledgerRows(pool, sale.saleId)).map((r) => r.paddle_number)).toContain(250000);
      // Nothing new or changed may be outside the range, including that row until it is fixed.
      expect(
        await refusedWith(
          pool,
          "update sale_registration set checked_in_at = now() where id = $1",
          [outside],
        ),
      ).toBe("23514");
      await pool.query("update sale_registration set paddle_number = 110 where id = $1", [outside]);
      const regC = await register(pool, sale, c, null);
      expect(
        await refusedWith(
          pool,
          "update sale_registration set paddle_number = 100000 where id = $1",
          [regC],
        ),
      ).toBe("23514");
    });
  });

  it("accepts only the three origins on a registration", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const sale = await seedSale(pool, 4);
      for (const [index, origin] of ["requested", "desk", "automatic"].entries()) {
        await pool.query(
          `insert into sale_registration (sale_id, user_id, buyer_legal_entity_id, status, origin)
           values ($1, $2, $3, 'approved', $4)`,
          [sale.saleId, sale.userIds[index], sale.entityId, origin],
        );
      }
      expect(
        await refusedWith(
          pool,
          `insert into sale_registration (sale_id, user_id, buyer_legal_entity_id, status, origin)
           values ($1, $2, $3, 'approved', 'robot')`,
          [sale.saleId, sale.userIds[3], sale.entityId],
        ),
      ).toBe("23514");
    });
  });

  it("rolls back to the state before, and applies again with the ledger rebuilt", async () => {
    await withTemporaryDatabase(async (pool) => {
      // Stop at 0424 so a later migration's ledger row does not sit above the one rolled back.
      await runMigrationsPerTransactionThrough(pool, WHEN_0424);
      const sale = await seedSale(pool, 1);
      await register(pool, sale, sale.userIds[0] as string, 120);

      await pool.query(rollback);

      expect(await ledgerEntries(pool)).toEqual([]);
      const gone = await pool.query<{ ledger: string | null; origin: boolean }>(
        `select to_regclass('public.sale_paddle')::text as ledger,
                exists (select 1 from information_schema.columns
                         where table_name = 'sale_registration' and column_name = 'origin') as origin`,
      );
      expect(gone.rows[0]).toEqual({ ledger: null, origin: false });

      await runMigrationsPerTransactionThrough(pool, WHEN_0424);
      expect((await ledgerRows(pool, sale.saleId)).map((r) => r.paddle_number)).toEqual([120]);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0424]);
    });
  });

  it("refuses to roll back while a released number or an automatic registration exists", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransaction(pool);
      const sale = await seedSale(pool, 2);
      const regA = await register(pool, sale, sale.userIds[0] as string, 130);
      await pool.query(
        `insert into sale_paddle (sale_id, paddle_number, registration_id, released_at, released_reason)
         values ($1, 130, $2, now(), 'cleared')`,
        [sale.saleId, regA],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/released paddle numbers/);

      await pool.query("delete from sale_paddle where sale_id = $1", [sale.saleId]);
      await pool.query(
        `insert into sale_registration (sale_id, user_id, buyer_legal_entity_id, status, origin)
         values ($1, $2, $3, 'approved', 'automatic')`,
        [sale.saleId, sale.userIds[1], sale.entityId],
      );
      await expect(pool.query(rollback)).rejects.toThrow(/automatic registrations/);
      // Neither refusal changed anything.
      expect(await ledgerEntries(pool)).toEqual([WHEN_0424]);
    });
  });

  it("rolls back harmlessly where 0424 never ran", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_0423);
      await pool.query(rollback);
      await runMigrationsPerTransaction(pool);
      expect(await ledgerEntries(pool)).toEqual([WHEN_0424]);
    });
  });
});
