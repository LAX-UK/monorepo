import { describe, expect, it } from "vitest";
import {
  LIST_PREVIEW_MAX_BYTES,
  listPlate,
  listPreview,
  portfolioImagePreview,
} from "./list-preview.js";

const PREFIX = "data:image/jpeg;base64,";
const ofLength = (bytes: number) => PREFIX + "A".repeat(bytes - PREFIX.length);

describe("listPreview", () => {
  it("keeps a typical preview", () => {
    const preview = ofLength(450);
    expect(listPreview(preview)).toBe(preview);
  });

  it("keeps one byte under the limit and drops one at the limit", () => {
    expect(listPreview(ofLength(LIST_PREVIEW_MAX_BYTES - 1))).not.toBeNull();
    expect(listPreview(ofLength(LIST_PREVIEW_MAX_BYTES))).toBeNull();
  });

  it("drops a larger preview", () => {
    expect(listPreview(ofLength(5000))).toBeNull();
  });

  it("drops a missing, empty or non-inline value", () => {
    expect(listPreview(undefined)).toBeNull();
    expect(listPreview(null)).toBeNull();
    expect(listPreview("")).toBeNull();
    expect(listPreview("https://cdn.test/a.jpg")).toBeNull();
  });

  it("counts bytes, not characters", () => {
    const wide = `${PREFIX}${"é".repeat(600)}`;
    expect(wide.length).toBeLessThan(LIST_PREVIEW_MAX_BYTES);
    expect(listPreview(wide)).toBeNull();
  });
});

describe("listPlate", () => {
  it("passes a #rrggbb colour in lower case", () => {
    expect(listPlate("#a1B2c3")).toBe("#a1b2c3");
  });

  it("drops anything else", () => {
    for (const bad of [undefined, null, "", "a1b2c3", "#abc", "#a1b2c3d4", "red", "#gggggg"]) {
      expect(listPlate(bad)).toBeNull();
    }
  });
});

describe("portfolioImagePreview", () => {
  it("carries a small preview and a valid colour", () => {
    expect(portfolioImagePreview({ blurDataURL: ofLength(400), dominantHex: "#AABBCC" })).toEqual({
      imageBlur: ofLength(400),
      imagePlate: "#aabbcc",
    });
  });

  it("leaves a too-large preview off and keeps the colour", () => {
    expect(portfolioImagePreview({ blurDataURL: ofLength(4000), dominantHex: "#aabbcc" })).toEqual({
      imagePlate: "#aabbcc",
    });
  });

  it("is empty when nothing is stored", () => {
    expect(portfolioImagePreview(undefined)).toEqual({});
    expect(portfolioImagePreview({ blurDataURL: null, dominantHex: null })).toEqual({});
  });
});
