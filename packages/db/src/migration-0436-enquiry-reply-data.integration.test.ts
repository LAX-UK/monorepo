import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runMigrationsPerTransactionThrough } from "./migrate-runner.js";
import {
  migrationTestDatabaseUrl as migrationUrl,
  withTemporaryDatabase,
} from "./testing/temporary-database.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rollback = readFileSync(join(__dirname, "../drizzle/0436_rollback.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(join(__dirname, "../drizzle/meta/_journal.json"), "utf8"),
) as { entries: { tag: string; when: number }[] };
const at = journal.entries.findIndex((e) => e.tag === "0436_enquiry_reply_data");
const THROUGH_BEFORE = journal.entries[at - 1]?.when ?? 0;
const WHEN_0436 = journal.entries[at]?.when ?? 0;

type Pool = import("pg").Pool;

const insertEnquiry = async (pool: Pool): Promise<string> => {
  const { rows } = await pool.query(
    `insert into marketing_enquiry (intent, topic, name, email, message)
     values ('general', 'buying', 'Test Sender', 'sender@example.com', 'A message of enough length')
     returning id`,
  );
  return rows[0].id;
};

const insertUser = async (pool: Pool, id: string) => {
  await pool.query(
    `insert into "user" (id, name, email, email_verified, created_at, updated_at)
     values ($1, 'Staff', $2, true, now(), now())`,
    [id, `${id}@example.com`],
  );
};

const insertMessage = (
  pool: Pool,
  enquiryId: string,
  direction: "inbound" | "outbound",
  rfcMessageId: string | null,
) =>
  pool.query(
    `insert into marketing_enquiry_message
       (enquiry_id, direction, subject, body, provider_message_id, matched_by, rfc_message_id)
     values ($1, $2, 'Re', 'Text', $3, $4, $5)`,
    [
      enquiryId,
      direction,
      direction === "inbound" ? `pm-${Math.random()}` : null,
      direction === "inbound" ? "token" : null,
      rfcMessageId,
    ],
  );

describe.skipIf(!migrationUrl)("migration 0436 enquiry reply data", { timeout: 180_000 }, () => {
  it("keeps earlier messages as they were, with no Message-ID", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, THROUGH_BEFORE);
      const enquiry = await insertEnquiry(pool);
      await pool.query(
        `insert into marketing_enquiry_message
           (enquiry_id, direction, subject, body, provider_message_id, matched_by)
         values ($1, 'inbound', 'Re', 'Text', 'pm-before', 'token')`,
        [enquiry],
      );

      await runMigrationsPerTransactionThrough(pool, WHEN_0436);

      const rows = await pool.query("select rfc_message_id from marketing_enquiry_message");
      expect(rows.rows).toEqual([{ rfc_message_id: null }]);
      const drafts = await pool.query(
        "select count(*)::int as n from marketing_enquiry_reply_draft",
      );
      expect(drafts.rows[0]).toEqual({ n: 0 });
    });
  });

  it("keeps a Message-ID on inbound rows only, and at most 998 characters", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0436);
      const enquiry = await insertEnquiry(pool);
      await insertMessage(pool, enquiry, "inbound", "<abc@mail.example.com>");
      await expect(
        insertMessage(pool, enquiry, "outbound", "<abc@mail.example.com>"),
      ).rejects.toThrow(/rfc_message_id_check/);
      await expect(
        insertMessage(pool, enquiry, "inbound", `<${"a".repeat(1000)}@x.test>`),
      ).rejects.toThrow(/rfc_message_id_check/);
    });
  });

  it("holds one draft per person per enquiry, of at most 5,000 characters, gone with either side", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0436);
      const enquiry = await insertEnquiry(pool);
      await insertUser(pool, "staff-1");
      const draft = (body: string) =>
        pool.query(
          `insert into marketing_enquiry_reply_draft (enquiry_id, user_id, body)
           values ($1, 'staff-1', $2)`,
          [enquiry, body],
        );
      await draft("Hello");
      await expect(draft("Again")).rejects.toThrow(/reply_draft_person_uidx/);
      await pool.query("delete from marketing_enquiry_reply_draft");
      await expect(draft("x".repeat(5001))).rejects.toThrow(/reply_draft_body_check/);
      await draft("x".repeat(5000));

      await pool.query(`delete from "user" where id = 'staff-1'`);
      expect((await pool.query("select 1 from marketing_enquiry_reply_draft")).rowCount).toBe(0);

      await insertUser(pool, "staff-2");
      await pool.query(
        `insert into marketing_enquiry_reply_draft (enquiry_id, user_id, body)
         values ($1, 'staff-2', 'Hello')`,
        [enquiry],
      );
      await pool.query("delete from marketing_enquiry where id = $1", [enquiry]);
      expect((await pool.query("select 1 from marketing_enquiry_reply_draft")).rowCount).toBe(0);
    });
  });

  it("rolls back cleanly, runs twice without error, and can be applied again", async () => {
    await withTemporaryDatabase(async (pool) => {
      await runMigrationsPerTransactionThrough(pool, WHEN_0436);
      const enquiry = await insertEnquiry(pool);
      await insertMessage(pool, enquiry, "inbound", "<abc@mail.example.com>");

      await pool.query(rollback);
      const columns = await pool.query(
        `select 1 from information_schema.columns
          where table_name = 'marketing_enquiry_message' and column_name = 'rfc_message_id'`,
      );
      expect(columns.rowCount).toBe(0);
      const table = await pool.query("select to_regclass('marketing_enquiry_reply_draft') as t");
      expect(table.rows[0]).toEqual({ t: null });
      const messages = await pool.query("select count(*)::int as n from marketing_enquiry_message");
      expect(messages.rows[0]).toEqual({ n: 1 });
      const ledger = await pool.query(
        "select 1 from drizzle.__drizzle_migrations where created_at = $1",
        [WHEN_0436],
      );
      expect(ledger.rowCount).toBe(0);

      await pool.query(rollback);
      await runMigrationsPerTransactionThrough(pool, WHEN_0436);
      await insertMessage(pool, enquiry, "inbound", "<def@mail.example.com>");
    });
  });
});
