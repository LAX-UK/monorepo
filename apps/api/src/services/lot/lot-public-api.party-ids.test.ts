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

describe("public lot list filtered by who is party to the lots", () => {
  const SELLER = "seller-account-1";
  const BUYER = "buyer-account-1";
  const run = async (filter: Record<string, unknown>, members: string[] = [], staff = false) => {
    const d = deps();
    await listLotsForPublicApi(
      d,
      { ...filter, limit: 10, offset: 0, resolveImages: false },
      staff ? "staff" : undefined,
      staff ? (["cataloguer"] as never) : undefined,
      new Set(members),
    );
    return (d.lotRepo.list as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
  };

  it("ignores a consignor filter from a reader who is not a member of that account", async () => {
    const used = await run({ sellerLegalEntityId: SELLER });
    expect(used).not.toHaveProperty("sellerLegalEntityId");
  });

  it("ignores a consignor filter naming an account the reader is not a member of", async () => {
    const used = await run({ sellerLegalEntityId: SELLER }, ["another-account"]);
    expect(used).not.toHaveProperty("sellerLegalEntityId");
  });

  it("keeps it for a member of the account, so the consignor's own pages work", async () => {
    const used = await run({ sellerLegalEntityId: SELLER }, [SELLER]);
    expect(used).toMatchObject({ sellerLegalEntityId: SELLER });
  });

  it("keeps it for staff", async () => {
    const used = await run({ sellerLegalEntityId: SELLER }, [], true);
    expect(used).toMatchObject({ sellerLegalEntityId: SELLER });
  });

  it("treats the buyer filters the same way", async () => {
    const used = await run({ winnerId: "someone", buyerLegalEntityId: BUYER });
    expect(used).not.toHaveProperty("winnerId");
    expect(used).not.toHaveProperty("buyerLegalEntityId");
    const own = await run({ winnerId: "someone", buyerLegalEntityId: BUYER }, [BUYER]);
    expect(own).not.toHaveProperty("winnerId");
    expect(own).toMatchObject({ buyerLegalEntityId: BUYER });
    const staff = await run({ winnerId: "someone", buyerLegalEntityId: BUYER }, [], true);
    expect(staff).toMatchObject({ winnerId: "someone", buyerLegalEntityId: BUYER });
  });

  it("keeps the server's own seller filter for any reader, without making them a member", async () => {
    const d = deps();
    const read = (staffRole?: string) =>
      listLotsForPublicApi(
        d,
        { limit: 10, offset: 0, resolveImages: false },
        staffRole,
        staffRole ? (["cataloguer"] as never) : undefined,
        new Set(),
        { sellerLegalEntityId: SELLER },
      );
    await read();
    await read("staff");
    for (const [used] of (d.lotRepo.list as ReturnType<typeof vi.fn>).mock.calls) {
      expect(used).toMatchObject({ sellerLegalEntityId: SELLER });
    }
  });

  it("keeps the other filters", async () => {
    const used = await run({ sellerLegalEntityId: SELLER, saleId: "s1" });
    expect(used).toMatchObject({ saleId: "s1" });
  });
});
