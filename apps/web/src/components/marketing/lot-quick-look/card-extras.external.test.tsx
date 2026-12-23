import type { SaleLotCardVM } from "@/components/sections/saleroom/view-models";
import type { CatalogLotVM } from "@auction/types";
import { describe, expect, it } from "vitest";
import { catalogLotCardExtras } from "./catalog-lot-card-extras";
import { saleroomLotCardExtras } from "./saleroom-lot-card-extras";

const viewer = {
  isAuthenticated: true,
  watchedLotIds: [],
  loginNextPath: "/search",
  canParticipate: true,
};

describe("watch hearts on lot cards", () => {
  const catalogLot = {
    id: "l1",
    title: "t",
    images: [],
    imageAlts: [],
    status: "active",
    currentPrice: "1",
    startingPrice: "1",
    auctionType: "english",
    marketingDetails: {},
    medium: null,
  } as unknown as CatalogLotVM;

  it("keeps the heart on a lot LAX runs and drops it on a lot run on ATG (search cards)", () => {
    expect(catalogLotCardExtras(catalogLot, viewer).save).not.toBeNull();
    expect(catalogLotCardExtras({ ...catalogLot, atgSaleState: "live" }, viewer).save).toBeNull();
  });

  const saleCard = (external: boolean) =>
    ({
      id: "l1",
      title: "t",
      href: "/lot/x/l1",
      status: "active",
      viewerIsWatching: false,
      cardLine: {
        label: "Bidding",
        value: "On ATG",
        time: "none",
        startsAt: null,
        endsAt: null,
        ...(external ? { external: true } : {}),
      },
    }) as unknown as SaleLotCardVM;

  it("does the same on the sale page's cards", () => {
    expect(saleroomLotCardExtras(saleCard(false), true).save).not.toBeNull();
    expect(saleroomLotCardExtras(saleCard(true), true).save).toBeNull();
  });
});
