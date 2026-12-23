export type MediaAssetRecord = {
  key: string;
  width: number;
  height: number;
  blurDataURL: string;
  /** The picture's main colour as lowercase `#rrggbb`; null until it has been read. */
  dominantHex?: string | null;
};

export interface IMediaAssetReader {
  lookupByKeys(keys: readonly string[]): Promise<Map<string, MediaAssetRecord>>;
}
