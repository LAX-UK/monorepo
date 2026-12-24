import { describe, expect, it } from "vitest";
import {
  DrizzleBidCeilingReader,
  PLATFORM_DEFAULT_CACHE_MS,
  usablePlatformDefault,
} from "./drizzle-bid-ceiling.reader.js";

describe("usablePlatformDefault", () => {
  it("keeps a positive amount as stored", () => {
    expect(usablePlatformDefault("100000000.00")).toBe("100000000.00");
    expect(usablePlatformDefault(" 250000 ")).toBe("250000");
    expect(usablePlatformDefault("0.01")).toBe("0.01");
  });

  it.each([null, undefined, "", "0", "0.00", "-5.00", "abc", "1e9", "10.001", "1,000.00", "NaN"])(
    "falls back to the built-in default for %j",
    (stored) => {
      expect(usablePlatformDefault(stored)).toBeNull();
    },
  );
});

describe("DrizzleBidCeilingReader connections and cache", () => {
  /** A database whose every select resolves to `rows`, counting the selects it served. */
  function fakeDb(rows: unknown[]) {
    const selects = { count: 0 };
    const chain: Record<string, unknown> = {};
    const link = () => chain;
    chain.from = link;
    chain.leftJoin = link;
    chain.where = (() => {
      const q = Promise.resolve(rows) as Promise<unknown[]> & { limit: () => Promise<unknown[]> };
      q.limit = async () => rows;
      return q;
    }) as unknown;
    const db = {
      select: () => {
        selects.count += 1;
        return chain;
      },
    };
    return { db: db as never, selects };
  }

  it("reads on the connection it is given, not its own", async () => {
    const own = fakeDb([]);
    const given = fakeDb([{ lotId: "lot-1", lotOverride: null, saleOverride: null }]);
    const reader = new DrizzleBidCeilingReader(own.db);
    await reader.forLot("lot-1", given.db);
    expect(own.selects.count).toBe(0);
    expect(given.selects.count).toBeGreaterThan(0);
  });

  it("keeps the platform default for 30 seconds, then reads it again", async () => {
    let now = 1_000;
    const { db, selects } = fakeDb([{ value: "250000.00" }]);
    const reader = new DrizzleBidCeilingReader(db, () => now);
    expect(await reader.platformDefault()).toBe("250000.00");
    now += PLATFORM_DEFAULT_CACHE_MS - 1;
    await reader.platformDefault();
    expect(selects.count).toBe(1);
    now += 2;
    await reader.platformDefault();
    expect(selects.count).toBe(2);
  });
});
