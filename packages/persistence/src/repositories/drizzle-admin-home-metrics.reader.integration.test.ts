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
