import { describe, expect, it } from "vitest";
import { metadataForArtist, metadataForSeller } from "./metadata-factory";

describe("metadataForArtist", () => {
  const artist = { id: "a1", name: "Albrecht Dürer" };

  it("titles the page with the registry kind, not the seller role", () => {
    expect(metadataForArtist({ ...artist, kind: "artist" }).title).toBe("Albrecht Dürer · Artist");
    expect(metadataForArtist({ ...artist, kind: "maker" }).title).toBe("Albrecht Dürer · Maker");
    expect(metadataForArtist({ ...artist, kind: "brand" }).title).toBe("Albrecht Dürer · Brand");
  });

  it("falls back to Artist when the kind is missing", () => {
    expect(metadataForArtist({ ...artist, kind: null }).title).toBe("Albrecht Dürer · Artist");
    expect(metadataForArtist(artist).title).toBe("Albrecht Dürer · Artist");
  });

  it("keeps the canonical address and a profile description of the kind", () => {
    const meta = metadataForArtist({ ...artist, kind: "maker" });
    expect(String(meta.alternates?.canonical)).toMatch(/\/artist\/albrecht-durer\/a1$/);
    expect(meta.openGraph?.description).toBe("Maker profile - Albrecht Dürer");
  });

  it("leaves the seller page title alone", () => {
    expect(metadataForSeller(artist).title).toBe("Albrecht Dürer · Seller");
  });
});
