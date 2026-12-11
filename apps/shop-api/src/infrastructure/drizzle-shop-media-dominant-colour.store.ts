import type { Database } from "@auction/db";
import { shopMediaAsset } from "@auction/db/schema";
import type { DominantColourBackfillStore } from "@auction/image-processing";
import type { ObjectStoragePort } from "@auction/object-storage";
import { and, asc, count, eq, gt, isNull } from "drizzle-orm";

/** Pictures uploaded to Shop are never larger than this; matches the artwork upload limit. */
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

const withoutColour = and(eq(shopMediaAsset.status, "active"), isNull(shopMediaAsset.dominantHex));

/** The active Shop pictures that have no main colour yet, read back from Shop's media storage. */
export function createDrizzleShopMediaDominantColourStore(
  db: Database,
  storage: Pick<ObjectStoragePort, "headObject" | "getObjectBytes">,
): DominantColourBackfillStore {
  return {
    async countMissing() {
      const [row] = await db.select({ total: count() }).from(shopMediaAsset).where(withoutColour);
      return { stored: row?.total ?? 0 };
    },
    async listMissing(afterKey, limit) {
      const rows = await db
        .select({ key: shopMediaAsset.key })
        .from(shopMediaAsset)
        .where(
          afterKey === null ? withoutColour : and(withoutColour, gt(shopMediaAsset.key, afterKey)),
        )
        .orderBy(asc(shopMediaAsset.key))
        .limit(limit);
      return rows.map((row) => row.key);
    },
    async readPicture(key) {
      const head = await storage.headObject(key);
      if (!head || head.byteSize <= 0) return null;
      return storage.getObjectBytes(key, Math.min(head.byteSize, MAX_PICTURE_BYTES));
    },
    async setDominantHex(key, dominantHex) {
      const updated = await db
        .update(shopMediaAsset)
        .set({ dominantHex })
        .where(and(eq(shopMediaAsset.key, key), isNull(shopMediaAsset.dominantHex)))
        .returning({ key: shopMediaAsset.key });
      return updated.length > 0;
    },
  };
}
