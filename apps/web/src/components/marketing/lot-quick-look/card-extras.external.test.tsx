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

  const staff = { ...viewer, canParticipate: false };

  it.each([
    ["LAX runs", {}, true],
    ["ATG runs, before bidding opens", { status: "scheduled", atgSaleState: "live" }, true],
    ["ATG runs, live or closing", { atgSaleState: "live", atgClosed: false }, true],
    ["ATG has ended", { status: "ended", atgSaleState: "live", atgClosed: true }, false],
    ["ATG has sold", { status: "ended", atgSaleState: "ended", atgSold: true }, false],
  ] as const)("search cards: a lot %s", (_, over, shown) => {
    const { save } = catalogLotCardExtras({ ...catalogLot, ...over }, viewer);
    expect(save !== null).toBe(shown);
  });

  it("gives staff no heart on a lot run on ATG, and leaves a LAX lot's as it was", () => {
    expect(catalogLotCardExtras({ ...catalogLot, atgSaleState: "live" }, staff).save).toBeNull();
    expect(catalogLotCardExtras(catalogLot, staff).save).not.toBeNull();
  });

  const saleCard = (external: boolean, closed = false) =>
    ({
      id: "l1",
      title: "t",
      href: "/lot/x/l1",
      status: closed ? "ended" : "active",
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
    // A sale run on ATG offers no Bid here to anyone, so `canParticipate` is false for clients too.
    const bid = { sale: null, viewer: null, canParticipate: false, viewerMayTakePart: true };
    expect(saleroomLotCardExtras(saleCard(true), true, bid).save).not.toBeNull();
    // Signed out, the heart is there and asks them to sign in.
    expect(saleroomLotCardExtras(saleCard(true), false, bid).save).not.toBeNull();
    expect(saleroomLotCardExtras(saleCard(true, true), true, bid).save).toBeNull();
    const staffBid = { ...bid, viewerMayTakePart: false };
    expect(saleroomLotCardExtras(saleCard(true), true, staffBid).save).toBeNull();
    expect(saleroomLotCardExtras(saleCard(false), true, staffBid).save).not.toBeNull();
  });
});
