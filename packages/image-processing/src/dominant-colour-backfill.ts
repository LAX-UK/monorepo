/** Rows are read and filled in groups of this many; the next group starts after the last key. */
export const DOMINANT_COLOUR_BATCH = 50;

/** What the backfill needs from one table of pictures (DIP: no database or storage here). */
export type DominantColourBackfillStore = {
  /** How many pictures have no main colour, by where they live (for example stored, external). */
  countMissing(): Promise<Record<string, number>>;
  /** Keys with no main colour, in key order, those after `afterKey` (the start when null). */
  listMissing(afterKey: string | null, limit: number): Promise<string[]>;
  /** The picture's bytes, or null when it is not there any more. */
  readPicture(key: string): Promise<Buffer | null>;
  /** Sets the colour of a picture that has none; false when it already has one. */
  setDominantHex(key: string, dominantHex: string): Promise<boolean>;
};

export type DominantColourBackfillOptions = {
  /** Without it nothing is read or written: the run only counts what is missing. */
  apply: boolean;
  /** Visit at most this many pictures. */
  limit?: number;
  batchSize?: number;
  /** Called for a picture that could not be read or measured; it is skipped, never retried. */
  onSkipped?: (key: string, reason: string) => void;
};

export type DominantColourBackfillReport =
  | { mode: "dry-run"; missing: Record<string, number> }
  | {
      mode: "apply";
      missing: Record<string, number>;
      visited: number;
      filled: number;
      /** Another writer set the colour first. */
      alreadySet: number;
      unreadable: number;
    };

/**
 * Fills the main colour of pictures that have none, a group at a time. The list is walked by key,
 * so a picture that cannot be read is passed once and never holds the run up, and a second run
 * only finds what is still empty.
 */
export async function backfillDominantColour(
  store: DominantColourBackfillStore,
  readColour: (bytes: Buffer) => Promise<string>,
  options: DominantColourBackfillOptions,
): Promise<DominantColourBackfillReport> {
  const missing = await store.countMissing();
  if (!options.apply) return { mode: "dry-run", missing };

  const batchSize = options.batchSize ?? DOMINANT_COLOUR_BATCH;
  const cap = options.limit ?? Number.POSITIVE_INFINITY;
  let visited = 0;
  let filled = 0;
  let alreadySet = 0;
  let unreadable = 0;
  let cursor: string | null = null;

  while (visited < cap) {
    const keys = await store.listMissing(cursor, Math.min(batchSize, cap - visited));
    if (keys.length === 0) break;
    for (const key of keys) {
      visited += 1;
      let colour: string;
      try {
        const bytes = await store.readPicture(key);
        if (!bytes || bytes.byteLength === 0) {
          unreadable += 1;
          options.onSkipped?.(key, "not_found");
          continue;
        }
        colour = await readColour(bytes);
      } catch (error) {
        unreadable += 1;
        options.onSkipped?.(key, error instanceof Error ? error.message : "failed");
        continue;
      }
      // A write error is not the picture's fault: it stops the run instead of being skipped.
      if (await store.setDominantHex(key, colour)) filled += 1;
      else alreadySet += 1;
    }
    cursor = keys[keys.length - 1] ?? cursor;
  }
  return { mode: "apply", missing, visited, filled, alreadySet, unreadable };
}
