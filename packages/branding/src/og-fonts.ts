/**
 * Loads the social card face for `next/og`'s `ImageResponse`. Node.js only (it reads a file), so
 * it is its own entry point, `@auction/branding/og-fonts`, and never part of the main index that
 * client code imports.
 */

import { readFile } from "node:fs/promises";
import { LAX_OG_FONT } from "./og-image.js";

export type LaxOgFont = {
  name: string;
  data: ArrayBuffer;
  weight: typeof LAX_OG_FONT.weight;
  style: typeof LAX_OG_FONT.style;
};

let cached: Promise<LaxOgFont[]> | null = null;

/** The `fonts` option for a LAX social card. Read once per process. */
export function loadLaxOgFonts(): Promise<LaxOgFont[]> {
  cached ??= readFile(new URL(`../og-fonts/${LAX_OG_FONT.file}`, import.meta.url)).then((file) => [
    {
      name: LAX_OG_FONT.name,
      data: file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer,
      weight: LAX_OG_FONT.weight,
      style: LAX_OG_FONT.style,
    },
  ]);
  // A failed read is not kept, so the next card tries again.
  cached.catch(() => {
    cached = null;
  });
  return cached;
}
