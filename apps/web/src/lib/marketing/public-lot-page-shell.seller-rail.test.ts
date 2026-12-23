import type { Lot } from "@auction/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const reads = vi.hoisted(() => ({
  getPublicLotDocuments: vi.fn(),
  getPublicLotWatchCount: vi.fn(),
  getPublicSaleWithLots: vi.fn(),
  getPublicMoreFromSeller: vi.fn(),
  getPublicEndingSoonLots: vi.fn(),
  getPublicLotById: vi.fn(),
}));
vi.mock("@/lib/data/http/public-catalogue.server", () => reads);
vi.mock("@/lib/data/http/artist-profile-public", () => ({ fetchRegistryArtistById: vi.fn() }));
vi.mock("@/lib/data/http/saleroom-status.server", () => ({ getServerSaleroomStatus: vi.fn() }));

import { loadPublicLotShell } from "./public-lot-page-data";

const lot = (id: string, over: Partial<Lot> = {}) => ({ id, saleId: null, ...over }) as Lot;

describe("loadPublicLotShell: the seller rail", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    reads.getPublicLotDocuments.mockResolvedValue([]);
    reads.getPublicLotWatchCount.mockResolvedValue(0);
    reads.getPublicSaleWithLots.mockResolvedValue(null);
    reads.getPublicMoreFromSeller.mockResolvedValue([]);
    reads.getPublicEndingSoonLots.mockResolvedValue([]);
  });

  it("reads the seller's other lots by the lot's id alone, and takes them as the rail's lots", async () => {
    const others = [lot("a"), lot("b")];
    reads.getPublicMoreFromSeller.mockResolvedValue(others);
    const shell = await loadPublicLotShell("current", async () => lot("current") as never);
    expect(reads.getPublicMoreFromSeller).toHaveBeenCalledWith("current");
    expect(shell?.relatedRaw).toEqual(others);
    expect(shell?.endingSoonRaw).toEqual([]);
    expect(reads.getPublicEndingSoonLots).not.toHaveBeenCalled();
  });

  it("reads the ending-soon lots only when neither the sale nor the seller has another lot", async () => {
    const soon = [lot("e1")];
    reads.getPublicEndingSoonLots.mockResolvedValue(soon);
    const shell = await loadPublicLotShell("current", async () => lot("current") as never);
    expect(shell?.relatedRaw).toEqual([]);
    expect(shell?.endingSoonRaw).toEqual(soon);
  });

  it("does not read them when the lot's sale has another lot", async () => {
    reads.getPublicSaleWithLots.mockResolvedValue({
      sale: { id: "s" },
      lots: [lot("current", { saleId: "s" }), lot("peer", { saleId: "s" })],
    });
    const shell = await loadPublicLotShell(
      "current",
      async () => lot("current", { saleId: "s" }) as never,
    );
    expect(shell?.endingSoonRaw).toEqual([]);
    expect(reads.getPublicEndingSoonLots).not.toHaveBeenCalled();
  });
});
