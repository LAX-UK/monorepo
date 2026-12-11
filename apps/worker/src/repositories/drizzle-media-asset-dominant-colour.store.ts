import type { Database } from "@auction/db";
import { mediaAsset } from "@auction/db";
import type { DominantColourBackfillStore } from "@auction/image-processing";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";

/**
 * The database half of the main-colour backfill for Bid's `media_asset`. Reading a picture's
 * bytes is not a database matter, so the script adds `readPicture` from storage.
 */
export class DrizzleMediaAssetDominantColourStore
  implements Omit<DominantColourBackfillStore, "readPicture">
{
  constructor(private readonly db: Database) {}

  async listMissing(afterKey: string | null, limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ key: mediaAsset.key })
      .from(mediaAsset)
      .where(
        afterKey === null
          ? isNull(mediaAsset.dominantHex)
          : and(isNull(mediaAsset.dominantHex), gt(mediaAsset.key, afterKey)),
      )
      .orderBy(asc(mediaAsset.key))
      .limit(limit);
    return rows.map((row) => row.key);
  }

  /** Pictures with no colour, split into pictures in LAX storage and pictures held as addresses. */
  async countMissing(): Promise<{ stored: number; external: number }> {
    const result = await this.db.execute<{ external: string; stored: string }>(sql`
      select
        count(*) filter (where ${mediaAsset.key} like 'https://%') as external,
        count(*) filter (where ${mediaAsset.key} not like 'https://%') as stored
      from ${mediaAsset}
      where ${mediaAsset.dominantHex} is null
    `);
    const row = result.rows[0];
    return { stored: Number(row?.stored ?? 0), external: Number(row?.external ?? 0) };
  }

  async setDominantHex(key: string, dominantHex: string): Promise<boolean> {
    const updated = await this.db
      .update(mediaAsset)
      .set({ dominantHex })
      .where(and(eq(mediaAsset.key, key), isNull(mediaAsset.dominantHex)))
      .returning({ key: mediaAsset.key });
    return updated.length > 0;
  }
}
