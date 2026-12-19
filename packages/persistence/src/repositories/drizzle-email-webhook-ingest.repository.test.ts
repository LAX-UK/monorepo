import type { Database } from "@auction/db";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { DrizzleEmailWebhookIngestRepository } from "./drizzle-email-webhook-ingest.repository.js";

function fakeDb() {
  const values = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn(() => ({ values }));
  const update = vi.fn();
  const db = { insert, update } as unknown as Database;
  return { db, values, insert, update };
}

describe("DrizzleEmailWebhookIngestRepository.insertEmailEvent", () => {
  const dialect = new PgDialect();

  it("writes a report about an email in one statement, emptied there when its answer was erased", async () => {
    const t = fakeDb();
    await new DrizzleEmailWebhookIngestRepository(t.db).insertEmailEvent({
      messageId: "provider-1",
      type: "delivered",
      provider: "postmark",
      payload: { Recipient: "alex@example.com" },
    });

    // One insert and no second statement that could leave the full payload stored.
    expect(t.insert).toHaveBeenCalledTimes(1);
    expect(t.update).not.toHaveBeenCalled();
    const row = t.values.mock.calls[0]?.[0] as { payload: SQL };
    const query = dialect.sqlToQuery(row.payload);
    expect(query.sql).toMatch(/^CASE WHEN EXISTS \(/);
    expect(query.sql).toContain("THEN '{}'::jsonb ELSE");
    expect(query.params).toContain("provider-1");
    expect(query.params).toContain(JSON.stringify({ Recipient: "alex@example.com" }));
  });

  it("stores a report with no message id as it is", async () => {
    const t = fakeDb();
    await new DrizzleEmailWebhookIngestRepository(t.db).insertEmailEvent({
      messageId: null,
      type: "delivered",
      provider: "postmark",
      payload: { a: 1 },
    });
    expect(t.update).not.toHaveBeenCalled();
    expect(t.values.mock.calls[0]?.[0]).toMatchObject({ payload: { a: 1 } });
  });
});
