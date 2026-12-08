import { type Database, createDb } from "@auction/db";
import { legalEntity, sale, saleroomSession, user } from "@auction/db/schema";
import { describe, expect, it } from "vitest";
import { DrizzleSaleroomRunningReader } from "./drizzle-saleroom-running.reader.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

const id = (n: number) => `a7e00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ids = {
  user: "running-reader-seller",
  le: id(1),
  paused: id(10),
  live: id(11),
  noRoom: id(12),
  pending: id(13),
  ended: id(14),
} as const;

describe.skipIf(!HAS_DB)("DrizzleSaleroomRunningReader (integration)", () => {
  it("finds the sales whose room is live or paused, not one pending, ended or absent, in one read", async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL required");
    const db = createDb(databaseUrl);
    const rollback = new Error("rollback_running_reader_test");
    const t = new Date("2026-10-01T00:00:00Z");
    const start = new Date("2026-10-20T10:00:00Z");
    const end = new Date("2026-11-01T18:00:00Z");

    try {
      await db.transaction(async (tx) => {
        await tx.insert(user).values({
          id: ids.user,
          name: "Seller",
          email: "running-reader-seller@integration.test",
          emailVerified: true,
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(legalEntity).values({
          id: ids.le,
          displayName: "Gallery",
          kind: "organisation",
          subkind: "gallery",
          createdByUserId: ids.user,
          status: "approved",
          createdAt: t,
          updatedAt: t,
        });
        await tx.insert(sale).values(
          [ids.paused, ids.live, ids.noRoom, ids.pending, ids.ended].map((saleId) => ({
            id: saleId,
            title: "Sale",
            startTime: start,
            endTime: end,
            createdByLegalEntityId: ids.le,
          })),
        );
        await tx.insert(saleroomSession).values([
          { saleId: ids.paused, status: "paused" },
          { saleId: ids.live, status: "live" },
          { saleId: ids.pending, status: "pending" },
          { saleId: ids.ended, status: "ended" },
        ]);

        const reader = new DrizzleSaleroomRunningReader(tx as unknown as Database);
        expect(
          await reader.findRunningSaleIds([
            ids.paused,
            ids.live,
            ids.noRoom,
            ids.pending,
            ids.ended,
          ]),
        ).toEqual(new Set([ids.paused, ids.live]));
        expect(await reader.findRunningSaleIds([])).toEqual(new Set());
        throw rollback;
      });
    } catch (err) {
      if (err !== rollback) throw err;
    }
  });
});
