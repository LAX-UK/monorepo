import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { EMAIL_LOGO_DIR, EMAIL_LOGO_RASTERS } from "../scripts/email-logo-raster.js";
import { EMAIL_LOGO_SRC_HEIGHT, EMAIL_LOGO_SRC_WIDTH, EMAIL_PRODUCT_LOGOS } from "../src/email.js";

const committed = (fileName: string) => readFileSync(new URL(fileName, EMAIL_LOGO_DIR));

/** A PNG's width and height are the first two fields of its header chunk. */
const headerSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

/** Premultiplied pixels, so the colour behind a fully transparent pixel cannot differ. */
async function pixels(png: Buffer): Promise<number[]> {
  const raw = await sharp(png).ensureAlpha().raw().toBuffer();
  return Array.from(raw, (value, index) => {
    if (index % 4 === 3) return value;
    const alpha = raw[index - (index % 4) + 3] ?? 0;
    return Math.round((value * alpha) / 255);
  });
}

/** Share of channels that differ by more than antialiasing does between platforms. */
function drift(a: readonly number[], b: readonly number[]): number {
  const changed = a.filter((value, index) => Math.abs(value - (b[index] ?? 0)) > 24);
  return changed.length / a.length;
}

describe("email lockup PNGs", () => {
  it.each(EMAIL_LOGO_RASTERS)(
    "$fileName matches what generate:email-logos writes",
    async ({ fileName, render }) => {
      const [actual, expected] = [committed(fileName), await render()];
      expect(headerSize(actual)).toEqual(headerSize(expected));
      expect(drift(await pixels(actual), await pixels(expected))).toBeLessThan(0.001);
    },
  );

  it("states the size of the lax bid lockup file", () => {
    expect(headerSize(committed("lax-bid-email.png"))).toEqual([
      EMAIL_LOGO_SRC_WIDTH,
      EMAIL_LOGO_SRC_HEIGHT,
    ]);
  });

  it.each(Object.entries(EMAIL_PRODUCT_LOGOS))(
    "%s is hosted at three and six times its display size",
    (_product, { url, url2x, displayWidth, displayHeight }) => {
      for (const [address, scale] of [
        [url, 3],
        [url2x, 6],
      ] as const) {
        const fileName = address.slice(address.lastIndexOf("/") + 1);
        expect(headerSize(committed(fileName))).toEqual([
          displayWidth * scale,
          displayHeight * scale,
        ]);
      }
    },
  );
});
