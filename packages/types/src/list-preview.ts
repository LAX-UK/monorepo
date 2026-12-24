/**
 * The most a list response may spend on one picture's stored preview. A preview is usually 300 to
 * 600 bytes; a larger one would bloat every card of a list, so a list carries none for it and the
 * card falls back to the picture's main colour, then to the hatched placeholder.
 */
export const LIST_PREVIEW_MAX_BYTES = 1024;

/**
 * A stored colour is passed on only when it is exactly `#rrggbb`. The one definition: the kit's
 * preview layer draws a plate on the same test (the kit sits above this package, so it imports it).
 */
export const PLATE_HEX = /^#[\da-f]{6}$/i;

/**
 * The preview a list may carry: the stored inline image when it is under {@link LIST_PREVIEW_MAX_BYTES}
 * bytes, otherwise null. A missing value, a value that is not an inline image, an empty one and one
 * of exactly the limit all read as null. Single-work reads do not use this: they carry the whole
 * preview.
 */
export function listPreview(blurDataURL: string | null | undefined): string | null {
  if (typeof blurDataURL !== "string" || !blurDataURL.startsWith("data:image/")) return null;
  return new TextEncoder().encode(blurDataURL).length < LIST_PREVIEW_MAX_BYTES ? blurDataURL : null;
}

/** The picture's main colour when it is a valid `#rrggbb`, lower-cased; otherwise null. */
export function listPlate(hex: string | null | undefined): string | null {
  return typeof hex === "string" && PLATE_HEX.test(hex) ? hex.toLowerCase() : null;
}

/**
 * A work's preview and main colour as the account's portfolio contract carries them
 * (`imageBlur`, `imagePlate`): the preview only when it is small enough for a list, the colour
 * only when valid. Each is left out when it does not apply, so the account falls back to the
 * hatched placeholder.
 */
export function portfolioImagePreview(
  source:
    | { blurDataURL?: string | null | undefined; dominantHex?: string | null | undefined }
    | null
    | undefined,
): { imageBlur?: string; imagePlate?: string } {
  const imageBlur = listPreview(source?.blurDataURL);
  const imagePlate = listPlate(source?.dominantHex);
  return {
    ...(imageBlur ? { imageBlur } : {}),
    ...(imagePlate ? { imagePlate } : {}),
  };
}
