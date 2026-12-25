import type { Database } from "@auction/db";
import { BID_CEILING_DEFAULT_SETTING_KEY, bidBiddingSetting, lot, sale } from "@auction/db/schema";
import { effectiveCeiling, parseMoneyToMinorUnits } from "@auction/domain";
import { eq, inArray } from "drizzle-orm";
import type { IBidCeilingReader } from "../interfaces/bid-ceiling.reader.js";

/**
 * The stored platform default as a usable amount, or `null` when it is missing or not a positive
 * amount, so a bad setting falls back to the built-in default instead of lowering or breaking
 * every ceiling.
 */
export function usablePlatformDefault(stored: string | null | undefined): string | null {
  if (stored == null || !/^\d+(\.\d{1,2})?$/.test(stored.trim())) return null;
  return parseMoneyToMinorUnits(stored.trim()) > 0n ? stored.trim() : null;
}

/** How long the stored platform default is kept in process. There is no write hook to invalidate it. */
export const PLATFORM_DEFAULT_CACHE_MS = 30_000;

/** Reads the effective bid ceiling from `lot.bid_ceiling`, `sale.bid_ceiling` and `bid_bidding_setting`. */
export class DrizzleBidCeilingReader implements IBidCeilingReader {
  private cached: { value: string | null; expiresAt: number } | null = null;

  constructor(
    private readonly db: Database,
    private readonly now: () => number = Date.now,
  ) {}

  async platformDefault(conn?: unknown): Promise<string> {
    return effectiveCeiling({ platformDefault: await this.storedPlatformDefault(this.on(conn)) });
  }

  async forLot(lotId: string, conn?: unknown): Promise<string | null> {
    return (await this.forLots([lotId], conn)).get(lotId) ?? null;
  }

  async forLots(lotIds: readonly string[], conn?: unknown): Promise<Map<string, string>> {
    const db = this.on(conn);
    const ids = [...new Set(lotIds)];
    const ceilings = new Map<string, string>();
    if (ids.length === 0) return ceilings;
    const rows = await db
      .select({ lotId: lot.id, lotOverride: lot.bidCeiling, saleOverride: sale.bidCeiling })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .where(inArray(lot.id, ids));
    if (rows.length === 0) return ceilings;
    const platformDefault = await this.storedPlatformDefault(db);
    for (const row of rows) {
      ceilings.set(
        row.lotId,
        effectiveCeiling({
          lotOverride: row.lotOverride,
          saleOverride: row.saleOverride,
          platformDefault,
        }),
      );
    }
    return ceilings;
  }

  private on(conn: unknown): Database {
    return (conn as Database | undefined) ?? this.db;
  }

  /** The stored default, kept for `PLATFORM_DEFAULT_CACHE_MS` so a bid does not read it every time. */
  private async storedPlatformDefault(db: Database): Promise<string | null> {
    const now = this.now();
    if (this.cached && this.cached.expiresAt > now) return this.cached.value;
    const value = await this.readPlatformDefault(db);
    this.cached = { value, expiresAt: now + PLATFORM_DEFAULT_CACHE_MS };
    return value;
  }

  private async readPlatformDefault(db: Database): Promise<string | null> {
    const [row] = await db
      .select({ value: bidBiddingSetting.value })
      .from(bidBiddingSetting)
      .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY))
      .limit(1);
    return usablePlatformDefault(row?.value);
  }
}
