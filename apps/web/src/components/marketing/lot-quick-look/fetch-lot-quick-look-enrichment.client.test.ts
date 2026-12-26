import { beforeEach, describe, expect, it, vi } from "vitest";

const lotGet = vi.fn();
const artistGet = vi.fn();
vi.mock("@/lib/data/http/hc-browser", () => ({
  getBrowserHc: () => ({
    lots: { ":id": { $get: lotGet } },
    artists: { ":id": { $get: artistGet } },
  }),
}));
vi.mock("@/lib/data/http/parse", () => ({ parseLotDetail: (raw: unknown) => raw }));
vi.mock("./lot-quick-look-enrichment", () => ({
  lotQuickLookEnrichmentFromLot: () => ({ medium: "Oil on canvas" }),
}));

import { fetchLotQuickLookEnrichment } from "./fetch-lot-quick-look-enrichment.client";

const respond = (data: unknown, ok = true) => ({ ok, json: async () => ({ data }) });

describe("fetchLotQuickLookEnrichment: the artist", () => {
  beforeEach(() => {
    lotGet.mockReset();
    artistGet.mockReset();
  });

  it("adds the artist's name from the artist's own read", async () => {
    lotGet.mockResolvedValue(respond({ artistId: "artist-1" }));
    artistGet.mockResolvedValue(respond({ displayName: " Ada Moreau " }));
    expect(await fetchLotQuickLookEnrichment("lot-1")).toEqual({
      medium: "Oil on canvas",
      artist: "Ada Moreau",
    });
  });

  it("reads no artist for a lot with none", async () => {
    lotGet.mockResolvedValue(respond({ artistId: null }));
    expect(await fetchLotQuickLookEnrichment("lot-1")).toEqual({ medium: "Oil on canvas" });
    expect(artistGet).not.toHaveBeenCalled();
  });

  it("keeps the rest when the artist read fails or names no one", async () => {
    lotGet.mockResolvedValue(respond({ artistId: "artist-1" }));
    artistGet.mockResolvedValueOnce(respond(null, false));
    expect(await fetchLotQuickLookEnrichment("lot-1")).toEqual({ medium: "Oil on canvas" });
    artistGet.mockResolvedValueOnce(respond({ displayName: "  " }));
    expect(await fetchLotQuickLookEnrichment("lot-1")).toEqual({ medium: "Oil on canvas" });
    artistGet.mockRejectedValueOnce(new Error("offline"));
    expect(await fetchLotQuickLookEnrichment("lot-1")).toEqual({ medium: "Oil on canvas" });
  });
});
