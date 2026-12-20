// @vitest-environment node
import {
  BinaryBitmap,
  GlobalHistogramBinarizer,
  QRCodeReader,
  RGBLuminanceSource,
} from "@zxing/library";
import { QRCodeSVG } from "qrcode.react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { QrTile } from "./qr-tile";

const SHORT_URL = "https://lax.bid/q/ab12cd";

/** Modules across the code at `includeMargin`: the code's own modules and a 4 module quiet zone each side. */
const modulesAcross = (svg: string) => Number(/viewBox="0 0 (\d+) /.exec(svg)?.[1]);

/**
 * Draws the SVG with each module `pixels` wide (2 to 5 is a sharp camera frame; the decoder's
 * finder search skips too coarsely on larger renders, which is its limit, not the code's), flat on white as a printer or a screen does, and reads it with a QR decoder. */
async function decode(svg: string, pixels: number): Promise<string> {
  const across = modulesAcross(svg);
  const width = Number(/width="(\d+)"/.exec(svg)?.[1]);
  const { data, info } = await sharp(Buffer.from(svg), { density: (72 * across * pixels) / width })
    .flatten({ background: "#ffffff" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const source = new RGBLuminanceSource(new Uint8ClampedArray(data), info.width, info.height);
  return new QRCodeReader()
    .decode(new BinaryBitmap(new GlobalHistogramBinarizer(source)))
    .getText();
}

const code = (size: number) => <QRCodeSVG value={SHORT_URL} size={size} level="M" includeMargin />;
const svgOf = (html: string) => html.slice(html.indexOf("<svg"), html.lastIndexOf("</svg>") + 6);

describe("QrTile", () => {
  const html = renderToStaticMarkup(<QrTile>{code(224)}</QrTile>);

  it("keeps the tile white in either theme: a light scheme scope on the surface token", () => {
    expect(html).toMatch(/^<div data-lax-scheme="light" class="[^"]*\bbg-lax-surface\b/);
    expect(html).not.toMatch(/\bbg-white\b|\bdark:/);
  });

  it("draws dark modules on a white ground whatever the theme: colours are in the SVG itself", () => {
    const svg = svgOf(html);
    expect(svg).toMatch(/<path fill="#FFFFFF"/);
    expect(svg).toMatch(/<path fill="#000000"/);
  });

  it("decodes to the short link when drawn at 2, 3, 4 and 5 pixels a module", async () => {
    // The SVG scales to any size, so what matters is the pixels a module gets, not the box size.
    const svg = svgOf(renderToStaticMarkup(code(224)));
    for (const pixels of [2, 3, 4, 5]) expect(await decode(svg, pixels)).toBe(SHORT_URL);
  });

  it("is a real check: the same code with light modules on a dark ground does not decode", async () => {
    const svg = svgOf(renderToStaticMarkup(code(224)))
      .replace('fill="#FFFFFF"', 'fill="#181a1a"')
      .replace('fill="#000000"', 'fill="#ededeb"');
    await expect(decode(svg, 4)).rejects.toThrow();
  });
});
