import { listPlate } from "@auction/types";
import { describe, expect, it } from "vitest";
import { previewLayerStyle } from "./media-preview-layer.js";

const PREVIEW = "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

const plate = (value: string | null | undefined) => previewLayerStyle(undefined, value);
const preview = (value: string | null | undefined) => previewLayerStyle(value, undefined);

describe("plate colour", () => {
  it("is kept only as exactly #rrggbb", () => {
    expect(plate("#a1B2c3")?.backgroundColor).toBe("#a1B2c3");
  });

  it.each([
    "",
    "a1b2c3",
    "#abc",
    "#a1b2c3d4",
    "#a1b2cg",
    "red",
    "#a1b2c3; background: url(x)",
    " #a1b2c3",
    "#a1b2c3\n",
  ])("drops %j", (value) => {
    expect(plate(value)).toBeUndefined();
  });

  it("drops a missing value", () => {
    expect(plate(null)).toBeUndefined();
    expect(plate(undefined)).toBeUndefined();
  });
});

describe("preview address", () => {
  it("keeps an inline image", () => {
    expect(preview(PREVIEW)?.backgroundImage).toBe(`url("${PREVIEW}")`);
  });

  it.each(["https://x.test/a.jpg", "/a.jpg", "javascript:alert(1)", "data:text/html,<b>"])(
    "draws only an inline image: %j is not drawn",
    (value) => {
      expect(preview(value)).toBeUndefined();
      expect(previewLayerStyle(value, "#112233")).toEqual({ backgroundColor: "#112233" });
    },
  );

  it("has no preview for an empty value", () => {
    expect(preview("")).toBeUndefined();
    expect(preview(null)).toBeUndefined();
  });

  it("cannot end its string or add a declaration", () => {
    const hostile = 'data:image/png;base64,AA");background:url(//evil.test/x);("\\';
    const background = String(preview(hostile)?.backgroundImage);
    // Every quote and backslash inside the value is escaped, so the string only ends at its own
    // closing quote, which is the last character before `)`.
    expect(background).toBe(`url(${JSON.stringify(hostile)})`);
    expect(background.slice(5, -2)).not.toMatch(/(?<!\\)"/);
  });
});

describe("previewLayerStyle", () => {
  it("prefers the preview over the plate", () => {
    expect(previewLayerStyle(PREVIEW, "#112233")).toEqual({
      backgroundImage: `url("${PREVIEW}")`,
    });
  });

  it("falls back to the plate when there is no usable preview", () => {
    expect(previewLayerStyle(undefined, "#112233")).toEqual({ backgroundColor: "#112233" });
    expect(previewLayerStyle("", "#112233")).toEqual({ backgroundColor: "#112233" });
  });

  it("has no layer with neither, or with an invalid plate", () => {
    expect(previewLayerStyle(undefined, undefined)).toBeUndefined();
    expect(previewLayerStyle(undefined, "#12")).toBeUndefined();
  });
});

describe("plate colour agrees with @auction/types", () => {
  it.each(["#a1B2c3", "#000000", "#fff", "#12345g", "red", "", " #aabbcc", "#aabbccdd", "aabbcc"])(
    "reads %j the same as listPlate",
    (value) => {
      expect(plate(value) !== undefined).toBe(listPlate(value) !== null);
    },
  );
});
