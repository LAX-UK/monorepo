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

/** Reads the effective bid ceiling from `lot.bid_ceiling`, `sale.bid_ceiling` and `bid_bidding_setting`. */
export class DrizzleBidCeilingReader implements IBidCeilingReader {
  constructor(private readonly db: Database) {}

  async platformDefault(): Promise<string> {
    return effectiveCeiling({ platformDefault: await this.storedPlatformDefault() });
  }

  async forLot(lotId: string): Promise<string | null> {
    return (await this.forLots([lotId])).get(lotId) ?? null;
  }

  async forLots(lotIds: readonly string[]): Promise<Map<string, string>> {
    const ids = [...new Set(lotIds)];
    const ceilings = new Map<string, string>();
    if (ids.length === 0) return ceilings;
    const rows = await this.db
      .select({ lotId: lot.id, lotOverride: lot.bidCeiling, saleOverride: sale.bidCeiling })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .where(inArray(lot.id, ids));
    if (rows.length === 0) return ceilings;
    const platformDefault = await this.storedPlatformDefault();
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

  private async storedPlatformDefault(): Promise<string | null> {
    const [row] = await this.db
      .select({ value: bidBiddingSetting.value })
      .from(bidBiddingSetting)
      .where(eq(bidBiddingSetting.key, BID_CEILING_DEFAULT_SETTING_KEY))
      .limit(1);
    return usablePlatformDefault(row?.value);
  }
}
