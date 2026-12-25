import { describe, expect, it } from "vitest";
import { pagePictureWithin, pictureFor } from "./page-picture";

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

describe("pictureFor", () => {
  const frame = (html: string) => {
    const el = document.createElement("div");
    el.innerHTML = html;
    return el;
  };

  it("is the pressed picture itself, or the one inside the pressed control", () => {
    const el = frame('<button id="b"><img alt="inside"></button><img id="i" alt="other">');
    expect(pictureFor(el.querySelector<HTMLElement>("#i"))?.getAttribute("alt")).toBe("other");
    expect(pictureFor(el.querySelector<HTMLElement>("#b"))?.getAttribute("alt")).toBe("inside");
  });

  it("is the picture beside a corner button, the slide on show in a gallery", () => {
    const pair = frame('<img alt="page 1"><img alt="page 2"><button id="b"></button>');
    expect(pictureFor(pair.querySelector<HTMLElement>("#b"))?.getAttribute("alt")).toBe("page 1");
    const gallery = frame(
      '<ul><li><img alt="one"></li><li data-current-slide><img alt="two"></li></ul><button id="b"></button>',
    );
    expect(pictureFor(gallery.querySelector<HTMLElement>("#b"))?.getAttribute("alt")).toBe("two");
  });

  it("is null when nothing was pressed or no picture is near", () => {
    expect(pictureFor(null)).toBeNull();
    expect(
      pictureFor(frame('<button id="b"></button>').querySelector<HTMLElement>("#b")),
    ).toBeNull();
  });
});
