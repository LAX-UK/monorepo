import { sql } from "drizzle-orm";
import type pg from "pg";
import { afterAll, describe, expect, it, vi } from "vitest";
import { type Database, closeDb, createDb } from "./client.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe.skipIf(!HAS_DB)("a broken database connection (integration)", () => {
  const reports: Array<{ source: string; code: string | null }> = [];
  const report = vi.fn((error: { code: string | null }, source: string) => {
    reports.push({ source, code: error.code });
  });
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db: Database = createDb(process.env.DATABASE_URL!, report);
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const admin: Database = createDb(process.env.DATABASE_URL!, () => {});
  const poolOf = (handle: Database) => (handle as Database & { $client: pg.Pool }).$client;

  afterAll(async () => {
    await closeDb(db);
    await closeDb(admin);
  });

  async function terminate(pid: number): Promise<void> {
    await admin.execute(sql`select pg_terminate_backend(${pid})`);
    await pause(200);
  }

  it("is reported, not thrown, when an idle connection is ended, and the next query works", async () => {
    const client = await poolOf(db).connect();
    const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
    client.release();
    const before = reports.length;

    await terminate(rows[0]?.pid ?? 0);

    expect(reports.slice(before).length).toBeGreaterThan(0);
    const result = await db.execute(sql`select 1 as ok`);
    expect((result as unknown as { rows: Array<{ ok: number }> }).rows[0]?.ok).toBe(1);
  });

  it("is reported, not thrown, when a checked-out connection is ended between statements", async () => {
    const client = await poolOf(db).connect();
    await client.query("begin");
    const { rows } = await client.query<{ pid: number }>("select pg_backend_pid() as pid");
    const before = reports.length;

    await terminate(rows[0]?.pid ?? 0);

    // The query that was waiting on the connection still fails, as it should.
    await expect(client.query("select 1")).rejects.toThrow();
    client.release(true);
    expect(reports.slice(before).map((r) => r.source)).toContain("client");
    // And the pool opens a fresh connection for the next one.
    const result = await db.execute(sql`select 2 as ok`);
    expect((result as unknown as { rows: Array<{ ok: number }> }).rows[0]?.ok).toBe(2);
  }, 30_000);
});
