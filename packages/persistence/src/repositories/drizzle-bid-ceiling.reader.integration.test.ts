import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  BID_CEILING_DEFAULT_SETTING_KEY,
  bidBiddingSetting,
  legalEntity,
  lot,
  sale,
  user,
} from "@auction/db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DrizzleBidCeilingReader,
  PLATFORM_DEFAULT_CACHE_MS,
} from "./drizzle-bid-ceiling.reader.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;
const WORKER_URL = process.env.DATABASE_URL_WORKER;

/**
 * The effective bid ceiling (lot, then sale, then platform default) against Postgres. The rows are
 * written as the owner; the reader runs as `api_app` and as `worker_app` (with `db:roles` applied),
 * the two roles that read it, so a missing SELECT grant on a new column or table fails here. The
 * platform default setting is changed for some cases and always put back.
 */
describe.skipIf(!OWNER_URL)("DrizzleBidCeilingReader (integration)", { timeout: 30_000 }, () => {
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(OWNER_URL!);
  const tag = randomUUID();
  const userId = `ceiling-user-${tag}`;
  const sellerId = randomUUID();
  const saleWithCeiling = randomUUID();
  const saleWithout = randomUUID();
  const now = new Date();
  const hour = 3_600_000;
  const lots = {
    plain: randomUUID(),
    ownOverride: randomUUID(),
    inRaisedSale: randomUUID(),
    inPlainSale: randomUUID(),
    ownAboveSale: randomUUID(),
    ownBelowSale: randomUUID(),
    ownAtMaximum: randomUUID(),
  };
  /**
   * A clock that moves past the cache window at every read, so a changed setting is seen at once.
   * The reader keeps the platform default for a short time in production; these cases change the
   * setting and read it straight back.
   */
  const uncachedClock = () => {
    let now = Date.now();
    return () => {
      now += PLATFORM_DEFAULT_CACHE_MS + 1;
      return now;
    };
  };
  const readers: [string, DrizzleBidCeilingReader][] = [
    ["owner", new DrizzleBidCeilingReader(owner, uncachedClock())],
    ...(API_URL ? [["api_app", new DrizzleBidCeilingReader(createDb(API_URL))] as const] : []),
    ...(WORKER_URL
      ? [["worker_app", new DrizzleBidCeilingReader(createDb(WORKER_URL))] as const]
      : []),
  ];
  let savedDefault: string | undefined;

  const newLot = (id: string, fields: Partial<typeof lot.$inferInsert> = {}) => ({
    id,
    title: `Ceiling ${id.slice(0, 4)}`,
    images: [],
    auctionType: "english" as const,
    startingPrice: "100.00",
    currentPrice: "100.00",
    minBidIncrement: "10.00",
    startTime: new Date(now.getTime() + 24 * hour),
    endTime: new Date(now.getTime() + 48 * hour),
    status: "scheduled" as const,
    sellerLegalEntityId: sellerId,
    createdAt: now,
    updatedAt: now,
    ...fields,
  });

  async function setDefault(value: string) {
    await owner
      .update(bidBiddingSetting)
      .set({ value })
      .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
  }

  beforeAll(async () => {
    const [setting] = await owner
      .select({ value: bidBiddingSetting.value })
      .from(bidBiddingSetting)
      .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY));
    savedDefault = setting?.value;
    await owner.insert(user).values({
      id: userId,
      name: userId,
      email: `${userId}@integration.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await owner.insert(legalEntity).values({
      id: sellerId,
      displayName: `Ceiling ${tag.slice(0, 4)}`,
      kind: "individual",
      subkind: "private_collector",
      createdByUserId: userId,
      status: "approved",
      createdAt: now,
      updatedAt: now,
    });
    const saleFields = {
      status: "scheduled" as const,
      startTime: new Date(now.getTime() + 24 * hour),
      endTime: new Date(now.getTime() + 48 * hour),
      createdByLegalEntityId: sellerId,
    };
    await owner.insert(sale).values([
      {
        id: saleWithCeiling,
        title: `Ceiling raised ${tag.slice(0, 4)}`,
        bidCeiling: "500000000.00",
        ...saleFields,
      },
      { id: saleWithout, title: `Ceiling plain ${tag.slice(0, 4)}`, ...saleFields },
    ]);
    await owner.insert(lot).values([
      newLot(lots.plain),
      newLot(lots.ownOverride, { bidCeiling: "2500000.00" }),
      newLot(lots.inRaisedSale, { saleId: saleWithCeiling }),
      newLot(lots.inPlainSale, { saleId: saleWithout }),
      newLot(lots.ownAboveSale, { saleId: saleWithCeiling, bidCeiling: "900000000.00" }),
      // A lot override below its sale's cannot lower it: an override only raises.
      newLot(lots.ownBelowSale, { saleId: saleWithCeiling, bidCeiling: "300000000.00" }),
      newLot(lots.ownAtMaximum, { bidCeiling: "1000000000.00" }),
    ]);
  });

  afterAll(async () => {
    if (savedDefault !== undefined) await setDefault(savedDefault);
    await owner.delete(lot).where(inArray(lot.id, Object.values(lots)));
    await owner.delete(sale).where(inArray(sale.id, [saleWithCeiling, saleWithout]));
    await owner.delete(legalEntity).where(eq(legalEntity.id, sellerId));
    await owner.delete(user).where(eq(user.id, userId));
  });

  // CI sets BID_CEILING_REQUIRED_ROLES (comma separated) in the jobs that have those role URLs, so
  // a missing URL fails here and the api_app and worker_app cases cannot be skipped unnoticed.
  it("runs the role cases CI requires", () => {
    const required = (process.env.BID_CEILING_REQUIRED_ROLES ?? "").split(",").filter(Boolean);
    for (const role of required) expect(readers.map(([name]) => name)).toContain(role);
  });

  it.each(readers)("reads the seeded platform default as %s", async (_role, reader) => {
    expect(await reader.platformDefault()).toBe("100000000.00");
  });

  it.each(readers)("applies lot over sale over platform default as %s", async (_role, reader) => {
    expect(await reader.forLot(lots.plain)).toBe("100000000.00");
    expect(await reader.forLot(lots.inPlainSale)).toBe("100000000.00");
    // 2,500,000.00 is below the platform default, and an override only raises.
    expect(await reader.forLot(lots.ownOverride)).toBe("100000000.00");
    expect(await reader.forLot(lots.inRaisedSale)).toBe("500000000.00");
    expect(await reader.forLot(lots.ownAboveSale)).toBe("900000000.00");
    expect(await reader.forLot(lots.ownBelowSale)).toBe("500000000.00");
    expect(await reader.forLot(lots.ownAtMaximum)).toBe("1000000000.00");
  });

  it.each(readers)(
    "gives no ceiling for a lot that does not exist as %s",
    async (_role, reader) => {
      expect(await reader.forLot(randomUUID())).toBeNull();
    },
  );

  it.each(readers)(
    "reads many lots at once and skips the ones it cannot find as %s",
    async (_role, reader) => {
      const missing = randomUUID();
      const map = await reader.forLots([
        lots.plain,
        lots.inRaisedSale,
        lots.ownAboveSale,
        lots.plain,
        missing,
      ]);
      expect([...map.entries()].sort()).toEqual(
        [
          [lots.plain, "100000000.00"],
          [lots.inRaisedSale, "500000000.00"],
          [lots.ownAboveSale, "900000000.00"],
        ].sort(),
      );
      expect((await reader.forLots([])).size).toBe(0);
    },
  );

  it("follows the stored platform default, and ignores one that is not a usable amount", async () => {
    const reader = readers[0]?.[1] as DrizzleBidCeilingReader;
    await setDefault("250000000.00");
    expect(await reader.platformDefault()).toBe("250000000.00");
    expect(await reader.forLot(lots.plain)).toBe("250000000.00");
    // The sale's override is below the new default, so it cannot lower it.
    expect(await reader.forLot(lots.inRaisedSale)).toBe("500000000.00");
    expect(await reader.forLot(lots.ownAtMaximum)).toBe("1000000000.00");
    for (const bad of ["", "0.00", "abc", "-1.00"]) {
      await setDefault(bad);
      expect(await reader.platformDefault(), bad).toBe("100000000.00");
    }
    await setDefault("5000000000.00");
    expect(await reader.platformDefault()).toBe("1000000000.00");
  });
});
