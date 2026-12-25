import { describe, expect, it } from "vitest";
import { pagePictureWithin } from "./page-picture";

function root(sizes: [number, number][]): HTMLElement {
  const el = document.createElement("div");
  sizes.forEach(([width, height], i) => {
    const img = document.createElement("img");
    img.alt = `picture ${i}`;
    img.getBoundingClientRect = () => ({ width, height }) as DOMRect;
    el.append(img);
  });
  return el;
}

describe("pagePictureWithin", () => {
  it("picks the stage picture over the strip's thumbnails", () => {
    const el = root([
      [64, 64],
      [640, 640],
      [64, 64],
    ]);
    expect(pagePictureWithin(el)?.getAttribute("alt")).toBe("picture 1");
  });

  it("is null when there is no picture, or none has a size", () => {
    expect(pagePictureWithin(null)).toBeNull();
    expect(pagePictureWithin(root([]))).toBeNull();
    expect(pagePictureWithin(root([[0, 0]]))).toBeNull();
  });
});
