import { describe, expect, it } from "vitest";
import { registryArtistProfileSchema } from "./artist.schema";

const row = { id: "a1", displayName: "Henry Lisle", slug: "henry-lisle" };

describe("registryArtistProfileSchema work image", () => {
  it("carries the work image of the public read", () => {
    const parsed = registryArtistProfileSchema.parse({
      ...row,
      workImageUrl: " https://img/w.jpg ",
    });
    expect(parsed.workImageUrl).toBe("https://img/w.jpg");
  });

  it("reads a missing or blank work image as none", () => {
    expect(registryArtistProfileSchema.parse(row).workImageUrl).toBeNull();
    expect(
      registryArtistProfileSchema.parse({ ...row, workImageUrl: " " }).workImageUrl,
    ).toBeNull();
    expect(
      registryArtistProfileSchema.parse({ ...row, workImageUrl: null }).workImageUrl,
    ).toBeNull();
  });
});
