import type { Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  getSaleDetailForPublicApi,
  listSaleLotsPageForPublicApi,
  listSalesForPublicApi,
} from "./sale-read.js";
import type { SaleServiceDeps } from "./sale-types.js";

const PARTIES = {
  winnerId: "sentinel-buyer-user",
  buyerLegalEntityId: "sentinel-buyer-account",
  sellerLegalEntityId: "sentinel-seller-account",
};
const PARTY_KEYS = Object.keys(PARTIES);

const sale = {
  id: "s1",
  title: "Autumn sale",
  status: "ended",
  coverImages: [],
} as unknown as Sale;

const soldLot = {
  id: "a",
  saleId: "s1",
  lotNumber: 1,
  title: "Lot 1",
  description: null,
  medium: null,
  dimensions: null,
  images: [],
  categoryId: "c1",
  auctionType: "english",
  status: "ended",
  startingPrice: "100.00",
  currentPrice: "900.00",
  reservePrice: null,
  marketingDetails: {},
  ...PARTIES,
} as unknown as Lot;

function deps(): SaleServiceDeps {
  return {
    saleRepo: {
      findById: vi.fn().mockResolvedValue(sale),
      list: vi.fn().mockResolvedValue([sale]),
    },
    lotRepo: {
      findBySaleId: vi.fn().mockResolvedValue([soldLot]),
      findBySaleIds: vi.fn().mockResolvedValue([soldLot]),
      listCatalogLotsBySalePage: vi.fn().mockResolvedValue({ items: [soldLot], total: 1 }),
    },
    saleFollowReader: null,
    mediaUrlResolver: undefined,
    catalogueMediaUrlResolver: undefined,
    mediaAssetEnricher: undefined,
    saleChannelReader: null,
  } as unknown as SaleServiceDeps;
}

function expectNoParties(row: unknown): void {
  for (const key of PARTY_KEYS) expect(row).not.toHaveProperty(key);
  const json = JSON.stringify(row);
  for (const value of Object.values(PARTIES)) expect(json).not.toContain(value);
  expect(row).toMatchObject({ id: "a", hasWinner: true });
}

describe("public sale reads of a sold lot", () => {
  it("name neither the buyer nor the seller on the sale page", async () => {
    const detail = await getSaleDetailForPublicApi(deps(), "s1", "someone-else");
    expectNoParties(detail?.data.lots[0]);
  });

  it("name neither on the paged catalogue", async () => {
    const page = await listSaleLotsPageForPublicApi(deps(), "s1", { limit: 40, offset: 0 });
    expectNoParties(page?.data.items[0]);
  });

  it("name neither in the sales list", async () => {
    const { data } = await listSalesForPublicApi(deps(), { limit: 10, offset: 0 } as never);
    expectNoParties(data[0]?.lots[0]);
  });

  it("give staff the real buyer and seller", async () => {
    const staff = { role: "staff", staffRoles: ["cataloguer"] } as never;
    const detail = await getSaleDetailForPublicApi(deps(), "s1", undefined, staff);
    expect(detail?.data.lots[0]).toMatchObject(PARTIES);
    const page = await listSaleLotsPageForPublicApi(deps(), "s1", { limit: 40, offset: 0 }, staff);
    expect(page?.data.items[0]).toMatchObject(PARTIES);
  });
});
