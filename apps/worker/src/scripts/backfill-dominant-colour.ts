/**
 * Fills the main colour of pictures stored before the colour was kept (`media_asset.dominant_hex`),
 * so a card can paint a plate in the work's own colour while the picture loads.
 *
 * Only pictures with no colour are visited, a group at a time and in key order, so a picture that
 * cannot be read is passed once and a second run finds only what is still empty. A colour that is
 * already set is never changed.
 *
 * Dry-run (default): counts the pictures with no colour, split into pictures in LAX storage and
 * pictures held as full https addresses. Nothing is read or written.
 *   pnpm --filter @auction/worker backfill:dominant-colour
 *
 * Apply:
 *   pnpm --filter @auction/worker backfill:dominant-colour -- --apply
 *
 * Optional:
 *   --limit=100   Visit at most this many pictures
 *
 * Pictures in Shop's media table are filled by the Shop API script of the same name.
 */
import { createDb } from "@auction/db";
import { backfillDominantColour, readDominantHex } from "@auction/image-processing";
import { loadWorkerEnv } from "../env.js";
import { fetchExternalPicture } from "../lib/external-picture.js";
import { createUploadStorage } from "../lib/upload-storage.js";
import { DrizzleMediaAssetProcessorRepository } from "../repositories/drizzle-media-asset-processor.repository.js";

function parseArgs(argv: string[]) {
  const limitArg = argv.find((arg) => arg.startsWith("--limit="));
  const limit = limitArg ? Number.parseInt(limitArg.split("=")[1] ?? "", 10) : undefined;
  if (limitArg && (!limit || Number.isNaN(limit) || limit <= 0)) {
    throw new Error("--limit must be a positive integer");
  }
  return { apply: argv.includes("--apply"), limit };
}

async function main() {
  const { apply, limit } = parseArgs(process.argv.slice(2));
  const env = loadWorkerEnv();
  const db = createDb(env.DATABASE_URL_WORKER ?? env.DATABASE_URL);
  const storage = createUploadStorage(env);
  const repo = new DrizzleMediaAssetProcessorRepository(db);

  const report = await backfillDominantColour(
    {
      countMissing: () => repo.countMissingDominantHex(),
      listMissing: (afterKey, size) => repo.listMissingDominantHex(afterKey, size),
      setDominantHex: (key, hex) => repo.setDominantHex(key, hex),
      readPicture: async (key) => {
        if (key.startsWith("https://")) return fetchExternalPicture(key);
        const head = await storage.headObject(key);
        if (!head || head.byteSize <= 0) return null;
        return storage.getObjectBytes(key, head.byteSize);
      },
    },
    readDominantHex,
    {
      apply,
      ...(limit != null ? { limit } : {}),
      onSkipped: (key, reason) => console.warn(JSON.stringify({ skipped: key, reason })),
    },
  );

  console.log(JSON.stringify(report, null, 2));
  if (!apply) console.log("Dry-run complete. Re-run with --apply to change anything.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
