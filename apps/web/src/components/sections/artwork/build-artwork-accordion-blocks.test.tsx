import { buildArtworkPageAccordionBlocks } from "@/components/sections/artwork/build-artwork-accordion-blocks";
import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/sections/artwork/redesign/bid-history-in-accordion", () => ({
  BidHistoryInAccordion: () => null,
}));

const lot = {
  id: "l1",
  title: "Untitled",
  currentPrice: "100.00",
  startingPrice: "100.00",
  buyerPremiumRate: "0.25",
  endTime: new Date("2026-12-13T19:00:00Z"),
  auctionType: "english",
  marketingDetails: { estimate: { low: "6000", high: "8000", currency: "GBP" } },
} as unknown as Lot;

const ids = (external: boolean) =>
  buildArtworkPageAccordionBlocks({ lot, artist: null, external }).map((b) => b.id);

describe("buildArtworkPageAccordionBlocks", () => {
  it("keeps the pre-sale estimate, fees, lot details and bid history for a LAX lot", () => {
    expect(ids(false)).toEqual(expect.arrayContaining(["estimate", "lot-details", "bid-history"]));
  });

  it("leaves out the estimate, fees, lot details and bid history for a lot run on ATG", () => {
    const out = ids(true);
    for (const id of ["estimate", "lot-details", "bid-history"]) expect(out).not.toContain(id);
  });
});
