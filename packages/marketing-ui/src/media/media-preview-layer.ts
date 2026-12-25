import type { CSSProperties } from "react";

/**
 * A stored colour is drawn only when it is exactly `#rrggbb`. The same test as `PLATE_HEX` in
 * `@auction/types` (`listPlate`), kept as its own copy on purpose: this module ships to every
 * page, and importing the other from here costs every route's start-up JavaScript (Home grew by
 * 83 bytes gzipped on lax bid). `media-preview-layer.test.ts` holds the two in step.
 */
const PLATE_HEX = /^#[\da-f]{6}$/i;
/** A preview is drawn only when it is an inline image. */
const INLINE_IMAGE = /^data:image\//;

/**
 * The background drawn under a picture while it loads: the stored preview first, then a plate in
 * the picture's main colour. `undefined` means neither applies and the hatched placeholder shows.
 * Plain CSS on the frame, so it costs no script and is in the server HTML. The frame carries
 * `lax-frame`, which centres and sizes the preview.
 *
 * The preview is drawn only when it starts with `data:image/`; anything else is ignored and the
 * plate (or the hatch) applies. The plate must be exactly `#rrggbb`. The preview is the stored
 * inline image, written as an escaped CSS string, so no stored value can end the string or add a
 * declaration. Never ask for a layer for the page's priority picture: that paints as soon as it
 * decodes, with no preview and no plate.
 */
export function previewLayerStyle(
  blurDataURL: string | null | undefined,
  plate: string | null | undefined,
): CSSProperties | undefined {
  // `test` reads a missing value as the text "undefined" or "null", which matches nothing.
  if (INLINE_IMAGE.test(blurDataURL as string))
    return { backgroundImage: `url(${JSON.stringify(blurDataURL)})` };
  return PLATE_HEX.test(plate as string) ? { backgroundColor: plate as string } : undefined;
}
