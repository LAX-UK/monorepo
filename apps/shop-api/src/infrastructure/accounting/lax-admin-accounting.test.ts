import type { Database } from "@auction/db";
import { type SQL, sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { createBooksStatusReader } from "./lax-admin-accounting.js";

function setup(rows: unknown[]) {
  const orderBy = vi.fn(async (..._order: unknown[]) => rows);
  const db = {
    select: () => ({ from: () => ({ where: () => ({ orderBy }) }) }),
  } as unknown as Database;
  return { reader: createBooksStatusReader(db), orderBy };
}

describe("createBooksStatusReader", () => {
  it("orders connections newest first, on granted columns only, so a duplicate shows the same dates every load", async () => {
    const newer = {
      connectionStatus: "healthy",
      connectedAt: new Date("2026-12-01T10:00:00Z"),
      lastRefreshedAt: new Date("2026-12-23T18:20:00Z"),
      lastRefreshErrorCode: null,
    };
    const older = {
      ...newer,
      connectedAt: new Date("2026-06-01T10:00:00Z"),
      lastRefreshedAt: null,
    };
    const { reader, orderBy } = setup([newer, older]);
    const status = await reader.read();
    expect(status).toMatchObject({
      state: "needs_reconnecting",
      problemCode: "duplicate_connection",
      connectedAt: "2026-12-01T10:00:00.000Z",
      lastRefreshedAt: "2026-12-23T18:20:00.000Z",
    });
    const order = new PgDialect().sqlToQuery(
      sql.join((orderBy.mock.calls[0] ?? []) as SQL[], sql`, `),
    ).sql;
    expect(order).toBe(
      '"zoho_books_connection"."connected_at" desc, "zoho_books_connection"."last_refreshed_at" desc, "zoho_books_connection"."connection_status" desc, "zoho_books_connection"."last_refresh_error_code" desc',
    );
    // shop_app is not granted `id`; ordering by it would be refused by the database.
    expect(order).not.toContain('"id"');
  });
});
