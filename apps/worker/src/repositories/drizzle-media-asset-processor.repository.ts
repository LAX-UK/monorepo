import type { Database } from "@auction/db";
import { lot, mediaAsset } from "@auction/db";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import type { IMediaAssetProcessorRepository } from "../interfaces/media-asset-processor.repository.js";

export class DrizzleMediaAssetProcessorRepository implements IMediaAssetProcessorRepository {
  constructor(private readonly db: Database) {}

  async upsertProcessed(input: {
    key: string;
    width: number;
    height: number;
    blurDataURL: string;
    dominantHex: string;
  }): Promise<void> {
    const { key, width, height, blurDataURL, dominantHex } = input;
    await this.db
      .insert(mediaAsset)
      .values({ key, width, height, blurDataURL, dominantHex })
      .onConflictDoUpdate({
        target: mediaAsset.key,
        set: {
          width,
          height,
          blurDataURL,
          dominantHex,
          processedAt: new Date(),
        },
      });
  }

  async listUnmeasuredExternalLotPictures(
    limit: number,
    exclude: readonly string[],
  ): Promise<string[]> {
    // Bind each URL as its own parameter inside ARRAY[...]: interpolating the JS array directly
    // expands to a row constructor, which Postgres cannot cast to text[].
    const skip =
      exclude.length > 0
        ? sql`and refs.url <> all(array[${sql.join(
            exclude.map((url) => sql`${url}`),
            sql`, `,
          )}]::text[])`
        : sql``;
    const result = await this.db.execute<{ url: string }>(sql`
      select distinct refs.url as url
      from (select ${lot.images}[1] as url from ${lot} where cardinality(${lot.images}) > 0) refs
      where refs.url like 'https://%'
        and not exists (select 1 from ${mediaAsset} ma where ma.key = refs.url)
        ${skip}
      order by refs.url
      limit ${limit}
    `);
    return result.rows.map((row) => row.url);
  }

  async listMissingDominantHex(afterKey: string | null, limit: number): Promise<string[]> {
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

  async countMissingDominantHex(): Promise<{ stored: number; external: number }> {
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
