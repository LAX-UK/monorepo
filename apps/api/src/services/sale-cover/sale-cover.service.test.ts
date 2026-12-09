import { describe, expect, it } from "vitest";
import { InMemorySaleCoverRepository } from "../../testing/in-memory-sale-cover.repository.js";
import { SaleCoverService } from "./sale-cover.service.js";

const SALE = "b2e48c7a-1f09-4d35-8a6e-5d3c9f7e2b14";
const LOT_A = "0b8f7a31-4c52-4f0e-9d63-1a7c2e5b9d40";
const LOT_B = "c4d2e6f8-3a1b-4c5d-8e7f-9a0b1c2d3e4f";

/** A repository whose first writes lose the race: someone else changes the list just before. */
class RacingRepository extends InMemorySaleCoverRepository {
  writesToLose: number;
  attempts = 0;
  constructor(writesToLose: number) {
    super();
    this.writesToLose = writesToLose;
  }
  override async setFeaturedLots(
    saleId: string,
    next: string[],
    expected: readonly string[],
  ): Promise<boolean> {
    this.attempts += 1;
    if (this.writesToLose > 0) {
      this.writesToLose -= 1;
      const found = this.sales.get(saleId);
      if (found) found.featuredLotIds = [...found.featuredLotIds, LOT_B];
    }
    return super.setFeaturedLots(saleId, next, expected);
  }
}

function setup(writesToLose: number) {
  const covers = new RacingRepository(writesToLose);
  covers.addSale(SALE);
  covers.addLot(LOT_A, { saleId: SALE, images: [] });
  covers.addLot(LOT_B, { saleId: SALE, images: [] });
  const service = new SaleCoverService({
    covers,
    homeSettings: { sellingImageKey: async () => null, setSellingImageKey: async () => {} },
    media: { lookupByKeys: async () => new Map() },
    analyses: { lookupByHashes: async () => new Map() },
  });
  return { covers, service };
}

describe("featured lots under concurrent edits", () => {
  it("writes nothing when a lot is already featured or already absent", async () => {
    const { covers, service } = setup(0);
    await service.featureLot(SALE, LOT_A);
    covers.attempts = 0;
    expect((await service.featureLot(SALE, LOT_A)).isOk()).toBe(true);
    expect((await service.unfeatureLot(SALE, LOT_B)).isOk()).toBe(true);
    expect(covers.attempts).toBe(0);
  });

  it("reads the list again and retries once when a single-lot change loses the race", async () => {
    const { covers, service } = setup(1);
    const result = await service.featureLot(SALE, LOT_A);
    expect(result._unsafeUnwrap().featuredLotIds).toEqual([LOT_B, LOT_A]);
    expect(covers.attempts).toBe(2);
  });

  it("refuses with 409 after the retry also loses", async () => {
    const { covers, service } = setup(2);
    const result = await service.featureLot(SALE, LOT_A);
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409, code: "featured_lots_changed" });
    expect(covers.attempts).toBe(2);
  });

  it("does not retry a replace that loses the race", async () => {
    const { covers, service } = setup(1);
    const result = await service.updateHome(SALE, {
      featuredLotIds: [LOT_A],
      expectedFeaturedLotIds: [],
    });
    expect(result._unsafeUnwrapErr()).toMatchObject({ status: 409, code: "featured_lots_changed" });
    expect(covers.attempts).toBe(1);
  });

  it("refuses a replace whose expected list is not the stored one, writing nothing", async () => {
    const { covers, service } = setup(0);
    await service.featureLot(SALE, LOT_A);
    covers.attempts = 0;
    const result = await service.updateHome(SALE, {
      subtitle: "Kept out",
      featuredLotIds: [LOT_B],
      expectedFeaturedLotIds: [],
    });
    expect(result._unsafeUnwrapErr().code).toBe("featured_lots_changed");
    expect(covers.attempts).toBe(0);
    expect(covers.sales.get(SALE)).toMatchObject({ featuredLotIds: [LOT_A], subtitle: null });
  });
});
