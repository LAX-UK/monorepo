import { describe, expect, it } from "vitest";
import { HOME_SELLING_IMAGES, resolveHomeSellingImages } from "./home-selling-images.js";

describe("resolveHomeSellingImages", () => {
  it("shows sold works from the newest sale with results", () => {
    expect(
      resolveHomeSellingImages({
        soldBySale: [["/a.jpg", "/b.jpg", "/c.jpg"]],
        comingUp: ["/x.jpg"],
      }),
    ).toEqual({ source: "sold", imageUrls: ["/a.jpg", "/b.jpg"] });
  });

  it("tops up from the next newest sales, in order", () => {
    expect(
      resolveHomeSellingImages({
        soldBySale: [["/a.jpg"], [], ["/b.jpg", "/c.jpg"]],
        comingUp: ["/x.jpg"],
      }),
    ).toEqual({ source: "sold", imageUrls: ["/a.jpg", "/b.jpg"] });
  });

  it("skips missing pictures and repeats while topping up", () => {
    expect(
      resolveHomeSellingImages({
        soldBySale: [
          [null, "", "/a.jpg"],
          [undefined, "/a.jpg", "/b.jpg"],
        ],
        comingUp: [],
      }).imageUrls,
    ).toEqual(["/a.jpg", "/b.jpg"]);
  });

  it("keeps one sold work rather than mixing in another source", () => {
    expect(
      resolveHomeSellingImages({
        soldBySale: [["/a.jpg"]],
        comingUp: ["/x.jpg"],
        staffImage: "/s.jpg",
      }),
    ).toEqual({ source: "sold", imageUrls: ["/a.jpg"] });
  });

  it("falls back to the highlights of the sale coming up when nothing sold", () => {
    expect(
      resolveHomeSellingImages({
        soldBySale: [[], [null]],
        comingUp: ["/x.jpg", "/y.jpg", "/z.jpg"],
        staffImage: "/s.jpg",
      }),
    ).toEqual({ source: "comingUp", imageUrls: ["/x.jpg", "/y.jpg"] });
  });

  it("falls back to the staff picture with nothing sold or coming up", () => {
    expect(
      resolveHomeSellingImages({ soldBySale: [], comingUp: [null], staffImage: " uploads/s.jpg " }),
    ).toEqual({ source: "staff", imageUrls: ["uploads/s.jpg"] });
  });

  it("shows the placeholder only when there is nothing at all", () => {
    expect(resolveHomeSellingImages({ soldBySale: [], comingUp: [], staffImage: "  " })).toEqual({
      source: "placeholder",
      imageUrls: [],
    });
    expect(resolveHomeSellingImages({ soldBySale: [], comingUp: [] }).source).toBe("placeholder");
  });

  it("shows two pictures by default and honours a smaller limit", () => {
    expect(HOME_SELLING_IMAGES).toBe(2);
    expect(
      resolveHomeSellingImages({ soldBySale: [["/a.jpg", "/b.jpg"]], comingUp: [], max: 1 })
        .imageUrls,
    ).toEqual(["/a.jpg"]);
  });
});
