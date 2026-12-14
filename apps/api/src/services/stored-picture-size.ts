import { type Result, err, ok } from "neverthrow";
import type { IMediaAssetEnricher } from "./interfaces/media-asset-enricher.js";

export type StoredPictureSizeError = {
  status: 409 | 422;
  code: "image_not_stored" | "image_processing";
  message: string;
};

/**
 * The pixel size of a cover picture, read from LAX storage. A cover must be a processed picture
 * uploaded to LAX: a link elsewhere, or a picture still being processed, is refused with the
 * reason.
 */
export async function storedPictureSize(
  media: Pick<IMediaAssetEnricher, "lookupByKeys">,
  key: string,
): Promise<Result<{ width: number; height: number }, StoredPictureSizeError>> {
  if (key.startsWith("http://") || key.startsWith("https://")) {
    return err({
      status: 422,
      code: "image_not_stored",
      message: "Cover pictures must be uploaded to LAX.",
    });
  }
  const found = await media.lookupByKeys([key]);
  const record = found.values().next().value;
  if (!record) {
    return err({
      status: 409,
      code: "image_processing",
      message: "That picture is still being processed. Try again in a moment.",
    });
  }
  return ok({ width: record.width, height: record.height });
}
