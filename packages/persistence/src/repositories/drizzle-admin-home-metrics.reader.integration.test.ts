import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { DrizzleAdminHomeMetricsReader } from "./drizzle-admin-home-metrics.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

describe.skipIf(!HAS_DB)("home metrics reader: payouts owed (integration)", () => {
  it("counts only positive live payouts; a clawback is never owed to a seller", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_payouts_owed_test");
    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminHomeMetricsReader(tx as unknown as Database, []);
        const tag = randomUUID().slice(0, 8);
        const userId = `po-owed-${tag}`;
        await tx.execute(sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
          VALUES (${userId}, ${userId}, ${`${userId}@integration.test`}, true, now(), now())`);

        const created = new Date("2032-03-10T10:00:00Z");
        const range = {
          start: new Date("2032-03-01T00:00:00Z"),
          end: new Date("2032-04-01T00:00:00Z"),
        };
        // One seller per payout: a seller may hold only one open payout at a time.
        const payout = async (status: string, net: number) => {
          const entityId = randomUUID();
          await tx.execute(sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
            VALUES (${entityId}, ${`po-owed-${tag}-${entityId.slice(0, 4)}`}, 'organisation', 'gallery', ${userId}, 'approved')`);
          await tx.execute(sql`INSERT INTO payout (legal_entity_id, period_start, period_end, gross_amount, platform_fee, stripe_fee, net_amount, status, created_at)
            VALUES (${entityId}, ${new Date(created.getTime() - 86_400_000)}, ${created}, ${net}, 0, 0, ${net}, ${status}, ${created})`);
        };
        await payout("scheduled", 250);
        await payout("clawback_pending", -400);
        // A refund line can sit as a scheduled payout with a negative net before the payout run.
        await payout("scheduled", -120);

        const intervals = await reader.intervals({
          kind: "payouts_due",
          from: range.start,
          to: range.end,
          department: null,
        });
        const mine = intervals.filter((i) => i.start.getTime() === created.getTime());
        expect(mine).toHaveLength(1);
        expect(mine.reduce((sum, i) => sum + i.amount, 0)).toBe(25_000);
        expect(intervals.every((i) => i.amount > 0)).toBe(true);

        const pipeline = await reader.pipeline(range);
        expect(pipeline.owedPence).toBe(25_000);
        expect(pipeline.owedPence).toBeGreaterThanOrEqual(0);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});

describe.skipIf(!HAS_DB)("home metrics reader: days to decide (integration)", () => {
  it("averages only decisions made after receipt; a decided-before-received row is excluded", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_days_to_decide_test");
    try {
      await db.transaction(async (tx) => {
        const reader = new DrizzleAdminHomeMetricsReader(tx as unknown as Database, []);
        const tag = randomUUID().slice(0, 8);
        const userId = `dtd-${tag}`;
        await tx.execute(sql`INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
          VALUES (${userId}, ${userId}, ${`${userId}@integration.test`}, true, now(), now())`);
        const entityId = randomUUID();
        await tx.execute(sql`INSERT INTO legal_entity (id, display_name, kind, subkind, created_by_user_id, status)
          VALUES (${entityId}, ${`dtd-${tag}`}, 'organisation', 'gallery', ${userId}, 'approved')`);

        const day = 86_400_000;
        const received = new Date("2033-03-10T10:00:00Z");
        const range = {
          start: new Date("2033-03-01T00:00:00Z"),
          end: new Date("2033-04-01T00:00:00Z"),
        };
        const submission = (createdAt: Date, reviewedAt: Date) =>
          tx.execute(sql`INSERT INTO item_submission (legal_entity_id, title, status, reviewed_at, created_at)
            VALUES (${entityId}, ${`dtd-${tag}`}, 'approved', ${reviewedAt}, ${createdAt})`);
        // Decided after 2 days and after 4 days, plus one decided 3 days before it was received.
        await submission(received, new Date(received.getTime() + 2 * day));
        await submission(received, new Date(received.getTime() + 4 * day));
        await submission(received, new Date(received.getTime() - 3 * day));

        const rows = await reader.flow({
          kind: "consignments_decided",
          range,
          grain: "day",
          department: null,
        });
        const total = rows.reduce((sum, r) => sum + r.total, 0);
        const decided = rows.reduce((sum, r) => sum + r.m, 0);
        // The two good rows are 20 and 40 tenths of a day; the bad row is not counted at all.
        expect(decided).toBe(2);
        expect(total).toBe(60);
        expect(rows.every((r) => r.total >= 0)).toBe(true);

        // A sibling with the same pattern: a source-of-funds case reviewed before it was opened.
        const sof = (createdAt: Date, reviewedAt: Date, buyer: string) =>
          tx.execute(sql`INSERT INTO source_of_funds (user_id, status, trigger, threshold_amount, exposure_amount, reviewed_at, created_at)
            VALUES (${buyer}, 'approved', 'manual', 1, 1, ${reviewedAt}, ${createdAt})`);
        await sof(received, new Date(received.getTime() + 2 * day), userId);
        await sof(received, new Date(received.getTime() - 3 * day), userId);
        const closed = await reader.flow({
          kind: "cases_closed",
          range,
          grain: "day",
          department: null,
        });
        // Both cases were closed (n = 2) but only the forward one has a duration (m = 1, 20).
        expect(closed.reduce((sum, r) => sum + r.m, 0)).toBe(1);
        expect(closed.reduce((sum, r) => sum + r.total, 0)).toBe(20);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
