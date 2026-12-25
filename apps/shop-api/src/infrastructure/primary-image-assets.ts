import type { Database } from "@auction/db";
import { shopArtworkImage, shopMediaAsset } from "@auction/db/schema";
import { asc, inArray } from "drizzle-orm";

/** The stored preview and main colour of one picture, as its asset row holds them. */
export type PrimaryImageAsset = {
  blurDataUrl: string | null;
  dominantHex: string | null;
};

/**
 * The asset row of each work's primary picture, by artwork id.
 *
 * `shop_artwork.primary_image_url` is not a storage key: the staff catalogue writer stores the
 * RESOLVED public URL there. The key lives in the work's first `shop_artwork_image` row
 * (`media_key`, by position), which is the same picture the writer resolved the column from. So the
 * lookup goes through that row. A work with no gallery row (a legacy import) falls back to the
 * column's own value, which an import stores as a bare key. A work whose picture has no asset row
 * (a seed path, an external address) is absent.
 */
export async function primaryImageAssetsByArtworkId(
  db: Database,
  works: ReadonlyArray<{ artworkId: string; primaryImageUrl: string | null }>,
): Promise<Map<string, PrimaryImageAsset>> {
  const ids = [...new Set(works.map((work) => work.artworkId))];
  if (ids.length === 0) return new Map();
  const galleryRows = await db
    .select({ artworkId: shopArtworkImage.artworkId, mediaKey: shopArtworkImage.mediaKey })
    .from(shopArtworkImage)
    .where(inArray(shopArtworkImage.artworkId, ids))
    .orderBy(asc(shopArtworkImage.position));
  const firstKey = new Map<string, string>();
  for (const row of galleryRows) {
    if (!firstKey.has(row.artworkId)) firstKey.set(row.artworkId, row.mediaKey);
  }
  const keyOf = (work: { artworkId: string; primaryImageUrl: string | null }) =>
    firstKey.get(work.artworkId) ?? work.primaryImageUrl ?? null;
  const keys = [...new Set(works.flatMap((work) => keyOf(work) ?? []))];
  if (keys.length === 0) return new Map();
  const assets = await db
    .select({
      key: shopMediaAsset.key,
      blurDataUrl: shopMediaAsset.blurDataUrl,
      dominantHex: shopMediaAsset.dominantHex,
    })
    .from(shopMediaAsset)
    .where(inArray(shopMediaAsset.key, keys));
  const byKey = new Map(assets.map((asset) => [asset.key, asset]));
  const out = new Map<string, PrimaryImageAsset>();
  for (const work of works) {
    const key = keyOf(work);
    const asset = key ? byKey.get(key) : undefined;
    if (asset) out.set(work.artworkId, asset);
  }
  return out;
}
