import type { Database } from "@auction/db";
import { lot, sale } from "@auction/db/schema";
import { STALE_EDIT_CODE } from "@auction/validators";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import { LotError } from "../lib/lot.error.js";
import { sameInstantMs } from "../lib/same-instant.js";
import { DrizzleLotRepository } from "./drizzle-lot.repository.js";
import { DrizzleSaleRepository } from "./drizzle-sale.repository.js";

const LOADED = new Date("2026-12-01T10:00:00.123Z");
const CHANGED = new Date("2026-12-01T10:05:00.456Z");

describe("the compare-and-set condition", () => {
  it("sits in the UPDATE's WHERE, cut to milliseconds, so it is decided with the write", () => {
    const query = drizzle
      .mock()
      .update(sale)
      .set({ title: "x" })
      .where(and(eq(sale.id, "s1"), sameInstantMs(sale.updatedAt, LOADED)))
      .toSQL();

    expect(query.sql).toContain(`date_trunc('milliseconds', "sale"."updated_at")`);
    expect(query.sql).toContain("::timestamptz");
    expect(query.params).toContain(LOADED.toISOString());
  });
});

/** A database whose guarded UPDATE matches nothing and whose follow-up read finds the row. */
function dbWhereUpdateMatchesNothing(currentUpdatedAt: Date | null) {
  const tx = {
    update: () => ({ set: () => ({ where: () => ({ returning: async () => [] }) }) }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (currentUpdatedAt ? [{ updatedAt: currentUpdatedAt }] : []),
        }),
      }),
    }),
  };
  return {
    transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => fn(tx),
  } as unknown as Database;
}

describe.each([
  ["lot", (db: Database) => new DrizzleLotRepository(db), lot],
  ["sale", (db: Database) => new DrizzleSaleRepository(db), sale],
] as const)("a %s update that carries the token", (noun, make) => {
  it("throws 409 stale_version, with when it changed, when the row has moved on", async () => {
    const repo = make(dbWhereUpdateMatchesNothing(CHANGED));

    const failure = await repo
      .update("id-1", { title: "x" }, { expectedUpdatedAt: LOADED })
      .catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(LotError);
    expect((failure as LotError).status).toBe(409);
    expect((failure as LotError).code).toBe(STALE_EDIT_CODE);
    expect((failure as LotError).message).toContain(noun);
    expect((failure as LotError).meta).toEqual({ currentUpdatedAt: CHANGED.toISOString() });
  });

  it("does not call a missing row stale", async () => {
    const repo = make(dbWhereUpdateMatchesNothing(null));

    const failure = await repo
      .update("id-1", { title: "x" }, { expectedUpdatedAt: LOADED })
      .catch((e: unknown) => e);

    expect(failure).not.toBeInstanceOf(LotError);
  });
});
