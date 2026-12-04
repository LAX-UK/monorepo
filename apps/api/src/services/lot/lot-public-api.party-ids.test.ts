import type { Lot } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { listLotsForPublicApi } from "./lot-public-api.js";
import type { LotServiceDeps } from "./lot-types.js";

const PARTIES = {
  winnerId: "sentinel-buyer-user",
  buyerLegalEntityId: "sentinel-buyer-account",
  sellerLegalEntityId: "sentinel-seller-account",
};

const soldLot = {
  id: "a",
  status: "ended",
  auctionType: "english",
  currentPrice: "900.00",
  startingPrice: "100.00",
  reservePrice: "500.00",
  ...PARTIES,
} as unknown as Lot;

const deps = () =>
  ({
    lotRepo: { list: vi.fn(async () => [soldLot]) },
    saleChannelReader: null,
    publicLotResults: { pendingAmong: async () => new Set<string>() },
  }) as unknown as LotServiceDeps;

const filter = { limit: 10, offset: 0, resolveImages: false };

describe("public lot list of a sold lot", () => {
  it("names neither the buyer nor the seller, and still says it sold", async () => {
    const { data } = await listLotsForPublicApi(deps(), filter, undefined);
    const [row] = data;
    for (const key of Object.keys(PARTIES)) expect(row).not.toHaveProperty(key);
    const json = JSON.stringify(row);
    for (const value of Object.values(PARTIES)) expect(json).not.toContain(value);
    expect(row).toMatchObject({ id: "a", hasWinner: true });
  });

  it("gives staff the real buyer and seller", async () => {
    const { data } = await listLotsForPublicApi(deps(), filter, "staff", ["cataloguer"] as never);
    expect(data[0]).toMatchObject(PARTIES);
  });
});
