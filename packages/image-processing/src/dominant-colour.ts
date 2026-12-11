import { toHex } from "@auction/domain";
import sharp from "sharp";
import { extractPalette } from "./cover/cover-pixels.js";
import { toRawPixels } from "./raw-pixels.js";

/** The picture is read at this size: plenty to find the colour most of it is made of. */
const SAMPLE_EDGE = 64;

/**
 * The colour most of a picture is made of, as lowercase `#rrggbb`. It is found the same way as a
 * sale cover's dominant colour. Transparent areas are read as white, the way the picture shows on
 * a page.
 */
export async function readDominantHex(bytes: Buffer): Promise<string> {
  const pixels = await toRawPixels(
    sharp(bytes).rotate().resize(SAMPLE_EDGE, SAMPLE_EDGE, { fit: "inside" }),
  );
  return toHex(extractPalette(pixels).dominant);
}

/**
 * Like `readDominantHex`, but a picture whose colour cannot be read gives null instead of an
 * error: the colour is a loading hint and must never stop a picture from being stored. `onMiss`
 * is told why, so the miss is logged.
 */
export async function readDominantHexOrNull(
  bytes: Buffer,
  onMiss: (error: unknown) => void,
): Promise<string | null> {
  try {
    return await readDominantHex(bytes);
  } catch (error) {
    onMiss(error);
    return null;
  }
}
