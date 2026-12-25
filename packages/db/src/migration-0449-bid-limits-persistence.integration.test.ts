import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const OWNER_URL = process.env.DATABASE_URL;
const HAS_DB = Boolean(OWNER_URL);
const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../drizzle");
const sqlOf = (name: string) =>
  readFileSync(join(drizzleDir, name), "utf8").replaceAll("--> statement-breakpoint", "");

/** The owner's connection, its session opened as `role` (a superuser may set any role). */
async function connect(role?: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: OWNER_URL as string });
  await client.connect();
  if (role) await client.query(`set role ${role}`);
  return client;
}

/** The error a statement raises: its SQLSTATE, or null when it went through. */
async function codeOf(client: pg.Client, text: string, values: unknown[] = []) {
  try {
    await client.query(text, values);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
}

const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
const INSUFFICIENT_PRIVILEGE = "42501";

describe.skipIf(!HAS_DB)("migration 0449 bid limits persistence (integration)", () => {
  let owner: pg.Client;
  let api: pg.Client;
  let worker: pg.Client;
  const tag = randomUUID().slice(0, 8);
  const tokens: string[] = [];
  const token = () => {
    const id = `it-${tag}-${randomUUID()}`;
    tokens.push(id);
    return id;
  };

  beforeAll(async () => {
    owner = await connect();
    api = await connect("api_app");
    worker = await connect("worker_app");
  });

  afterAll(async () => {
    await owner?.query("delete from bid_large_confirmation_use where token_id = any($1)", [tokens]);
    await Promise.all([api?.end(), worker?.end(), owner?.end()]);
  });

  it("seeds the platform default ceiling once", async () => {
    const { rows } = await owner.query<{ value: string }>(
      "select value from bid_bidding_setting where key = 'bid_ceiling_default'",
    );
    expect(rows).toHaveLength(1);
    // Staff may have changed it since; the seed only ever sets the first value.
    expect(Number(rows[0]?.value)).toBeGreaterThan(0);
  });

  it("adds no ceiling to an existing lot or sale, and no confirmation to an existing absentee bid", async () => {
    for (const [table, column] of [
      ["lot", "bid_ceiling"],
      ["sale", "bid_ceiling"],
      ["absentee_bid", "large_confirmed_at"],
    ] as const) {
      const { rows } = await owner.query<{ n: string }>(
        `select count(*) as n from ${table} where ${column} is not null`,
      );
      expect(Number(rows[0]?.n), `${table}.${column}`).toBe(0);
    }
  });

  /**
   * Runs `fn` in a transaction that is always abandoned. Foreign keys are switched off for it
   * (checks stay on), so a lot and a sale can be written without building their owners.
   */
  async function inAbandonedTransaction(fn: (client: pg.Client) => Promise<void>) {
    const client = await connect();
    try {
      await client.query("begin");
      await client.query("set local session_replication_role = replica");
      await fn(client);
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  }

  async function insertSale(client: pg.Client, ceiling: string | null) {
    const entity = randomUUID();
    return codeOf(
      client,
      `insert into sale (title, start_time, end_time, created_by_legal_entity_id, bid_ceiling)
       values ($1, now(), now() + interval '1 day', $2, $3)`,
      [`ceiling-it-${tag}`, entity, ceiling],
    );
  }

  async function insertLot(client: pg.Client, ceiling: string | null) {
    return codeOf(
      client,
      `insert into lot (title, auction_type, start_time, end_time, starting_price, current_price,
                        seller_legal_entity_id, bid_ceiling)
       values ($1, 'english', now(), now() + interval '1 day', '10.00', '10.00', $2, $3)`,
      [`ceiling-it-${tag}`, randomUUID(), ceiling],
    );
  }

  it("refuses a ceiling of zero, below zero or above the technical maximum, on a lot and on a sale", async () => {
    for (const insert of [insertSale, insertLot]) {
      for (const bad of ["0", "-1", "0.00", "1000000000.01", "99999999999999.99"]) {
        await inAbandonedTransaction(async (client) => {
          expect(await insert(client, bad), `${insert.name} ${bad}`).toBe(CHECK_VIOLATION);
        });
      }
    }
  });

  it("lets a lot or a sale hold no ceiling, the smallest one, or exactly the technical maximum", async () => {
    for (const insert of [insertSale, insertLot]) {
      for (const good of [null, "0.01", "100000000.00", "1000000000.00"]) {
        await inAbandonedTransaction(async (client) => {
          expect(await insert(client, good), `${insert.name} ${good}`).toBeNull();
        });
      }
    }
  });

  it("lets an absentee bid record when a large maximum was confirmed", async () => {
    const { rows } = await owner.query<{ is_nullable: string; data_type: string }>(
      `select is_nullable, data_type from information_schema.columns
        where table_name = 'absentee_bid' and column_name = 'large_confirmed_at'`,
    );
    expect(rows).toEqual([{ is_nullable: "YES", data_type: "timestamp with time zone" }]);
  });

  it("makes a confirmation token single-use, even when two requests race", async () => {
    const id = token();
    const results = await Promise.all([
      codeOf(api, "insert into bid_large_confirmation_use (token_id) values ($1)", [id]),
      codeOf(
        await connect("api_app"),
        "insert into bid_large_confirmation_use (token_id) values ($1)",
        [id],
      ),
    ]);
    expect(results.filter((code) => code === null)).toHaveLength(1);
    expect(results.filter((code) => code === UNIQUE_VIOLATION)).toHaveLength(1);
  });

  it("lets the Bid API add and read used tokens, never change or remove one", async () => {
    const id = token();
    expect(
      await codeOf(api, "insert into bid_large_confirmation_use (token_id) values ($1)", [id]),
    ).toBeNull();
    const { rows } = await api.query(
      "select token_id from bid_large_confirmation_use where token_id = $1",
      [id],
    );
    expect(rows).toHaveLength(1);
    expect(
      await codeOf(
        api,
        "update bid_large_confirmation_use set used_at = now() where token_id = $1",
        [id],
      ),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await codeOf(api, "delete from bid_large_confirmation_use where token_id = $1", [id]),
    ).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it("lets the worker read and purge used tokens, never add or change one", async () => {
    const id = token();
    await owner.query(
      "insert into bid_large_confirmation_use (token_id, used_at) values ($1, now() - interval '31 days')",
      [id],
    );
    expect(
      await codeOf(worker, "insert into bid_large_confirmation_use (token_id) values ($1)", [
        token(),
      ]),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await codeOf(
        worker,
        "update bid_large_confirmation_use set used_at = now() where token_id = $1",
        [id],
      ),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    const purged = await worker.query(
      "delete from bid_large_confirmation_use where token_id = $1 and used_at < now() - interval '30 days'",
      [id],
    );
    expect(purged.rowCount).toBe(1);
  });

  it("lets the Bid API read and update the settings and the worker only read them", async () => {
    expect(
      (await api.query("select value from bid_bidding_setting where key = 'bid_ceiling_default'"))
        .rows,
    ).toHaveLength(1);
    expect(
      await codeOf(
        api,
        "update bid_bidding_setting set value = value where key = 'bid_ceiling_default'",
      ),
    ).toBeNull();
    expect(
      await codeOf(api, "delete from bid_bidding_setting where key = 'bid_ceiling_default'"),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      (
        await worker.query(
          "select value from bid_bidding_setting where key = 'bid_ceiling_default'",
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      await codeOf(
        worker,
        "update bid_bidding_setting set value = value where key = 'bid_ceiling_default'",
      ),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(
      await codeOf(worker, "insert into bid_bidding_setting (key, value) values ('x', 'y')"),
    ).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it("rolls back and applies again cleanly, in one transaction that is then abandoned", async () => {
    const client = await connect();
    try {
      await client.query("begin");
      await client.query(
        sqlOf("0449_rollback.sql")
          .replace(/^BEGIN;$/m, "")
          .replace(/^COMMIT;$/m, ""),
      );
      const gone = await client.query(
        "select to_regclass('bid_bidding_setting') as s, to_regclass('bid_large_confirmation_use') as u",
      );
      expect(gone.rows[0]).toEqual({ s: null, u: null });
      await client.query(sqlOf("0449_bid_limits_persistence.sql"));
      const back = await client.query<{ value: string }>(
        "select value from bid_bidding_setting where key = 'bid_ceiling_default'",
      );
      expect(back.rows[0]?.value).toBe("100000000.00");
      expect(await codeOf(client, "update lot set bid_ceiling = $1 where false", ["0"])).toBeNull();
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  });
});
