export interface IMediaAssetProcessorRepository {
  upsertProcessed(input: {
    key: string;
    width: number;
    height: number;
    blurDataURL: string;
    dominantHex: string;
  }): Promise<void>;

  /**
   * Primary lot pictures held as full https addresses (seeded or imported, not uploaded) that
   * have no stored size yet, skipping the addresses in `exclude`.
   */
  listUnmeasuredExternalLotPictures(limit: number, exclude: readonly string[]): Promise<string[]>;

  /** Keys with no stored main colour, in key order, those after `afterKey` (the start when null). */
  listMissingDominantHex(afterKey: string | null, limit: number): Promise<string[]>;

  /** How many stored pictures have no main colour yet, split by where the picture lives. */
  countMissingDominantHex(): Promise<{ stored: number; external: number }>;

  /** Sets the main colour of a picture that has none. Never changes one that is already set. */
  setDominantHex(key: string, dominantHex: string): Promise<boolean>;
}
