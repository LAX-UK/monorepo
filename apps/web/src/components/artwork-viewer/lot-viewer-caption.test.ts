import { describe, expect, it } from "vitest";
import { lotViewerCaption } from "./lot-viewer-caption";

describe("lotViewerCaption", () => {
  it("names the work, its maker and year, then its medium and size", () => {
    expect(
      lotViewerCaption({
        title: "Evening sky over the Thames",
        artist: "Ada Moore",
        year: "1994",
        medium: "Oil on canvas",
        dimensions: "90 x 120 cm",
      }),
    ).toEqual({
      title: "Evening sky over the Thames",
      artist: "Ada Moore",
      year: "1994",
      medium: "Oil on canvas",
      size: "90 × 120 cm",
    });
  });

  it("leaves out whatever the lot does not have", () => {
    expect(
      lotViewerCaption({ title: "Steel diver's wristwatch", artist: " ", medium: null }),
    ).toEqual({ title: "Steel diver's wristwatch" });
  });
});
