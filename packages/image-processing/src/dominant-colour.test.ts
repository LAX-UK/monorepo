import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { readDominantHex } from "./dominant-colour.js";

function solid(width: number, height: number, background: string, format: "png" | "jpeg" = "png") {
  const image = sharp({ create: { width, height, channels: 3, background } });
  return (format === "png" ? image.png() : image.jpeg({ quality: 100 })).toBuffer();
}

describe("readDominantHex", () => {
  it("reads a flat picture as its own colour, in lowercase #rrggbb", async () => {
    expect(await readDominantHex(await solid(40, 30, "#c8321e"))).toBe("#c8321e");
  });

  it("returns the colour most of the picture is made of, not the average", async () => {
    const base = await solid(100, 100, "#1f3a5f");
    const patch = await solid(20, 100, "#f2e6c9");
    const bytes = await sharp(base)
      .composite([{ input: patch, left: 80, top: 0 }])
      .png()
      .toBuffer();
    expect(await readDominantHex(bytes)).toBe("#1f3a5f");
  });

  it("reads transparent areas as white", async () => {
    const bytes = await sharp({
      create: { width: 20, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    expect(await readDominantHex(bytes)).toBe("#ffffff");
  });

  it("always answers a six-digit hex, for a photograph too", async () => {
    expect(await readDominantHex(await solid(300, 200, "#7a8b3c", "jpeg"))).toMatch(
      /^#[0-9a-f]{6}$/,
    );
  });

  it("refuses bytes that are not a picture", async () => {
    await expect(readDominantHex(Buffer.from("not an image"))).rejects.toThrow();
  });
});
