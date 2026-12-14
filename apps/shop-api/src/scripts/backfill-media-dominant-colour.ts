/**
 * Fills the main colour of Shop and Art pictures uploaded before the colour was kept
 * (`shop_media_asset.dominant_hex`), so a card can paint a plate in the work's own colour while
 * the picture loads.
 *
 * Only active pictures with no colour are visited, a group at a time and in key order, so a
 * picture that cannot be read is passed once and a second run finds only what is still empty. A
 * colour that is already set is never changed.
 *
 * Dry-run (default): counts the pictures with no colour. Nothing is read or written.
 *   pnpm --filter @auction/shop-api backfill:media-dominant-colour
 *
 * Apply:
 *   pnpm --filter @auction/shop-api backfill:media-dominant-colour -- --apply
 *
 * Optional:
 *   --limit=100   Visit at most this many pictures
 *
 * Pictures in Bid's media table are filled by the worker script of the same purpose.
 */
import { parseArgs } from "node:util";
import { closeDb, createDb } from "@auction/db";
import { backfillDominantColour, readDominantHex } from "@auction/image-processing";
import { loadShopApiEnv } from "../env.js";
import { createDrizzleShopMediaDominantColourStore } from "../infrastructure/drizzle-shop-media-dominant-colour.store.js";
import { resolveShopMediaStorage } from "../infrastructure/shop-media-storage.js";

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    apply: { type: "boolean", default: false },
    limit: { type: "string" },
  },
});

const limit = values.limit === undefined ? undefined : Number.parseInt(values.limit, 10);
if (values.limit !== undefined && (!limit || Number.isNaN(limit) || limit <= 0)) {
  throw new Error("--limit must be a positive integer");
}

const env = loadShopApiEnv();
const db = createDb(env.DATABASE_URL_SHOP);
try {
  const mediaStorage = resolveShopMediaStorage(env);
  if (values.apply && !mediaStorage) {
    throw new Error("backfill-media-dominant-colour: S3 media storage must be configured to apply");
  }
  const store = createDrizzleShopMediaDominantColourStore(
    db,
    mediaStorage?.storage ?? {
      headObject: async () => null,
      getObjectBytes: async () => null,
    },
  );
  const report = await backfillDominantColour(store, readDominantHex, {
    apply: values.apply,
    ...(limit !== undefined ? { limit } : {}),
    onSkipped: (key, reason) => console.warn(JSON.stringify({ skipped: key, reason })),
  });
  console.log(JSON.stringify(report, null, 2));
  if (!values.apply) console.log("Dry-run complete. Re-run with --apply to change anything.");
} finally {
  await closeDb(db);
}
