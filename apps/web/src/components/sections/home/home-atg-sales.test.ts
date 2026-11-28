import {
  toHeroSaleSlideVM,
  toHomeUpcomingAuctionTileVM,
} from "@/components/sections/home/home-view-models";
import type { SaleListRow } from "@/lib/sale-list-row";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const sale = (extra: Partial<Sale> = {}): Sale =>
  ({
    id: "s1",
    title: "Contemporary Art & Prints",
    status: "draft",
    sellingPlatform: "atg",
    atgDistribution: "public_marketplace",
    atgAuctionState: "live",
    deliveryMode: "online",
    coverImages: [],
    startTime: new Date("2026-11-29T18:00:00Z"),
    endTime: new Date("2026-12-13T19:00:00Z"),
    ...extra,
  }) as unknown as Sale;

const at = (iso: string) => new Date(iso);
const open = at("2026-12-01T12:00:00Z");
const closing = at("2026-12-13T19:10:00Z");

describe("the home cover slide for a sale run on ATG", () => {
  it("is read as live, with a moment instead of a LAX countdown", () => {
    const slide = toHeroSaleSlideVM(sale(), open);
    expect(slide).toMatchObject({
      status: "active",
      external: true,
      timeLine: "Lots close from Sun 13 Dec, 19:00 GMT",
    });
    expect(slide).not.toHaveProperty("startIso");
    expect(slide).not.toHaveProperty("endIso");
  });

  it("says when bidding opens before the sale starts", () => {
    const slide = toHeroSaleSlideVM(sale(), at("2026-11-27T12:00:00Z"));
    expect(slide.status).toBe("scheduled");
    expect(slide.timeLine).toBe("Bidding opens Sun 29 Nov, 18:00 GMT");
  });

  it("wears the phase as its badge, with no time line, once lots are closing or bidding has finished", () => {
    const closingSlide = toHeroSaleSlideVM(sale(), closing);
    expect(closingSlide.modeBadge).toBe("Closing now");
    expect(closingSlide).not.toHaveProperty("timeLine");
    const finished = toHeroSaleSlideVM(sale({ atgBiddingClosed: true }), closing);
    expect(finished.modeBadge).toBe("Bidding closed");
    expect(finished).not.toHaveProperty("timeLine");
  });

  it("keeps the LAX countdown for a sale LAX runs", () => {
    const lax = toHeroSaleSlideVM(sale({ sellingPlatform: "lax", status: "active" }), open);
    expect(lax).toMatchObject({ endIso: "2026-12-13T19:00:00.000Z" });
    expect(lax).not.toHaveProperty("external");
  });
});

describe("the home auction tile for a sale run on ATG", () => {
  const row = (s: Sale): SaleListRow => ({ sale: s, lots: [], lotCount: 3 }) as never;

  // Dates are far from today so the tile, which reads the current time, stays in the same phase.
  const openSale = sale({
    startTime: at("2020-01-01T00:00:00Z"),
    endTime: at("2099-01-01T00:00:00Z"),
  });

  it("is read as live with the neutral phase pill, and has no live clock", () => {
    const tile = toHomeUpcomingAuctionTileVM(row(openSale));
    expect(tile.status).toBe("active");
    expect(tile.statusPill).toEqual({ label: "Live on LAX Auctions", dot: true });
    expect(tile).not.toHaveProperty("countdownEndIso");
    expect(tile).not.toHaveProperty("isLive");
  });

  it("keeps the live clock and Live for a sale LAX runs", () => {
    const tile = toHomeUpcomingAuctionTileVM(
      row({ ...openSale, status: "active", sellingPlatform: "lax" }),
    );
    expect(tile.isLive).toBe(true);
    expect(tile.countdownEndIso).toBeDefined();
    expect(tile).not.toHaveProperty("statusPill");
  });
});
