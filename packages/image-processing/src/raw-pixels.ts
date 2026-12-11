import type sharp from "sharp";

/** Raw sRGB pixels, three bytes per pixel, row by row, with any transparency read as white. */
export type RawPixels = { data: Buffer; width: number; height: number };

/** Decodes a sharp pipeline to flat opaque sRGB pixels: the form every colour reader works on. */
export async function toRawPixels(pipeline: sharp.Sharp): Promise<RawPixels> {
  const { data, info } = await pipeline
    .flatten({ background: "#ffffff" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}
