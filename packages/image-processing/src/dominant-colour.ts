import { toHex } from "@auction/domain";
import sharp from "sharp";
import { extractPalette } from "./cover/cover-pixels.js";

/** The picture is read at this size: plenty to find the colour most of it is made of. */
const SAMPLE_EDGE = 64;

/**
 * The colour most of a picture is made of, as lowercase `#rrggbb`. It is the same dominant colour
 * a sale cover stores, so a plate painted with it matches the cover logic. Transparent areas are
 * read as white, the way the picture shows on a page.
 */
export async function readDominantHex(bytes: Buffer): Promise<string> {
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize(SAMPLE_EDGE, SAMPLE_EDGE, { fit: "inside" })
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return toHex(extractPalette({ data, width: info.width, height: info.height }).dominant);
}
