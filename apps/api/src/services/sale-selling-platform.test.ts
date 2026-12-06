import type { AtgLotPublicResult, AtgSaleOwnershipSnapshot, Lot, Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import {
  withAtgLotResults,
  withAtgLotStates,
  withAtgLotsOfSales,
  withSellingPlatforms,
} from "./sale-selling-platform.js";

function ownership(
  atgRemoteStatus: string,
  sellingPlatform: AtgSaleOwnershipSnapshot["sellingPlatform"],
  counts: { lots?: number; ended?: number; sold?: number } = {},
): AtgSaleOwnershipSnapshot {
  return {
    saleStatus: "draft",
    atgRemoteStatus,
    atgLinked: true,
    atgSoldLotCount: counts.sold ?? 1,
    atgLotCount: counts.lots ?? 3,
    atgEndedLotCount: counts.ended ?? 0,
    atgDistribution: "public_marketplace",
    atgWhiteLabelUrl: null,
    sellingPlatform,
  } as AtgSaleOwnershipSnapshot;
}

const lot = (id: string, saleId: string | null, status: Lot["status"] = "draft") =>
  ({ id, saleId, status }) as Lot;

const result = (outcome: AtgLotPublicResult["outcome"], hammerPrice: string | null = null) =>
  ({ outcome, hammerPrice, numberOfBids: 0 }) satisfies AtgLotPublicResult;

describe("withSellingPlatforms", () => {
  const draftSale = (id: string) => ({ id, status: "draft" }) as Sale;

  it("says bidding is closed only when ATG has ended every lot", async () => {
    const reader = {
      getSaleOwnerships: vi.fn().mockResolvedValue(
        new Map([
          ["open", ownership("published", "atg", { lots: 3, ended: 2 })],
          ["done", ownership("published", "atg", { lots: 3, ended: 3 })],
          ["empty", ownership("published", "atg", { lots: 0, ended: 0, sold: 0 })],
        ]),
      ),
    };
    const sales = await withSellingPlatforms(reader, [
      draftSale("open"),
      draftSale("done"),
      draftSale("empty"),
    ]);
    expect(sales.map((s) => [s.id, s.atgAuctionState, s.atgBiddingClosed])).toEqual([
      ["open", "live", false],
      ["done", "live", true],
      ["empty", "live", false],
    ]);
  });

  it("passes on the sale's page on LAX Auctions when staff have set it", async () => {
    const link = "https://auctions.lax.bid/auctions/9846/laxc10004";
    const reader = {
      getSaleOwnerships: vi.fn().mockResolvedValue(
        new Map([
          ["set", { ...ownership("published", "atg"), atgWhiteLabelUrl: link }],
          ["unset", ownership("published", "atg")],
        ]),
      ),
    };
    const sales = await withSellingPlatforms(reader, [draftSale("set"), draftSale("unset")]);
    expect(sales.map((s) => s.atgWhiteLabelUrl)).toEqual([link, undefined]);
  });

  it("gives no sold count while the auction is live", async () => {
    const reader = {
      getSaleOwnerships: vi
        .fn()
        .mockResolvedValue(
          new Map([["s", ownership("published", "atg", { lots: 10, ended: 4, sold: 3 })]]),
        ),
    };
    const [sale] = await withSellingPlatforms(reader, [draftSale("s")]);
    expect(sale).toMatchObject({ atgAuctionState: "live", atgLotCount: 10 });
    expect(sale).not.toHaveProperty("atgSoldLotCount");
  });

  it("carries the sale's the-saleroom page when staff added one, and nothing when not", async () => {
    const link = "https://www.the-saleroom.com/en-gb/auction-catalogues/lax/catalogue-1";
    const reader = {
      getSaleOwnerships: vi.fn().mockResolvedValue(
        new Map([
          ["with", { ...ownership("published", "atg"), atgSaleroomUrl: link }],
          ["without", { ...ownership("published", "atg"), atgSaleroomUrl: null }],
        ]),
      ),
    };
    const [withLink, withoutLink] = await withSellingPlatforms(reader, [
      draftSale("with"),
      draftSale("without"),
    ]);
    expect(withLink).toMatchObject({ atgSaleroomUrl: link });
    expect(withoutLink).not.toHaveProperty("atgSaleroomUrl");
  });

  describe("the premium rate a public page may print", () => {
    const rateOf = async (
      sale: Partial<Sale>,
      owned: Partial<AtgSaleOwnershipSnapshot> = {},
    ): Promise<unknown> => {
      const reader = {
        getSaleOwnerships: vi
          .fn()
          .mockResolvedValue(new Map([["s", { ...ownership("published", "atg"), ...owned }]])),
      };
      const [out] = await withSellingPlatforms(reader, [{ ...draftSale("s"), ...sale } as Sale]);
      return (out as Sale).atgBuyerPremiumRate;
    };

    it("is the sale's flat rate", async () => {
      expect(await rateOf({ buyerPremiumRate: "0.10", buyerPremiumTiers: null })).toBe("0.10");
      expect(await rateOf({ buyerPremiumRate: "0.10", buyerPremiumTiers: [] })).toBe("0.10");
    });

    it("is left out when the sale has bands, whether or not they can be read", async () => {
      const bands = [{ hammerThresholdMinor: 0, rate: "0.2" }];
      expect(await rateOf({ buyerPremiumRate: "0.10", buyerPremiumTiers: bands })).toBeUndefined();
      expect(
        await rateOf({ buyerPremiumRate: "0.10", buyerPremiumTiers: "oops" as never }),
      ).toBeUndefined();
    });

    it("is left out while the last sync or fee check left an error", async () => {
      expect(
        await rateOf(
          { buyerPremiumRate: "0.10", buyerPremiumTiers: null },
          { atgHasSyncError: true },
        ),
      ).toBeUndefined();
    });

    it("is left out when the sale has no rate", async () => {
      expect(await rateOf({ buyerPremiumTiers: null })).toBeUndefined();
    });
  });

  it("carries the lot and sold counts the ended label reads", async () => {
    const reader = {
      getSaleOwnerships: vi
        .fn()
        .mockResolvedValue(
          new Map([["s", ownership("closed", "atg", { lots: 151, ended: 151, sold: 112 })]]),
        ),
    };
    const [sale] = await withSellingPlatforms(reader, [draftSale("s")]);
    expect(sale).toMatchObject({
      atgAuctionState: "ended",
      atgBiddingClosed: true,
      atgLotCount: 151,
      atgSoldLotCount: 112,
    });
  });
});

describe("withAtgLotStates", () => {
  it("tags draft lots of live and ended ATG sales", async () => {
    const reader = {
      getSaleOwnerships: vi.fn().mockResolvedValue(
        new Map([
          ["live", ownership("published", "atg")],
          ["ended", ownership("closed", "atg")],
          ["free", ownership("draft", "free")],
        ]),
      ),
      getLotResults: vi.fn().mockResolvedValue(
        new Map([
          ["l1", result("open")],
          ["l6", result("not_sold")],
          ["l2", result("sold", "9200.00")],
          ["l3", result("not_sold")],
        ]),
      ),
    };

    const rows = await withAtgLotStates(reader, [
      lot("l1", "live"),
      lot("l6", "live"),
      lot("l2", "ended"),
      lot("l3", "ended"),
      lot("l4", "free"),
      lot("l5", "live", "active"),
    ]);

    expect(reader.getSaleOwnerships).toHaveBeenCalledWith(["live", "ended", "free"]);
    expect(reader.getLotResults).toHaveBeenCalledTimes(1);
    expect(reader.getLotResults).toHaveBeenCalledWith(["live", "ended"]);
    expect(
      rows.map((r) => [r.id, r.atgSaleState, r.atgClosed, r.atgSold, r.atgHammerPrice]),
    ).toEqual([
      ["l1", "live", false, undefined, undefined],
      ["l6", "live", true, undefined, undefined],
      ["l2", "ended", true, true, "9200.00"],
      ["l3", "ended", true, false, undefined],
      ["l4", undefined, undefined, undefined, undefined],
      ["l5", undefined, undefined, undefined, undefined],
    ]);
  });

  it("gives no result while the auction is still open, even for a lot ATG reports sold", async () => {
    const reader = {
      getSaleOwnerships: vi
        .fn()
        .mockResolvedValue(new Map([["live", ownership("published", "atg")]])),
      getLotResults: vi.fn().mockResolvedValue(new Map([["l1", result("sold", "9200.00")]])),
    };
    const [row] = await withAtgLotStates(reader, [lot("l1", "live")]);
    expect(row).toMatchObject({ atgSaleState: "live", atgClosed: true });
    expect(row).not.toHaveProperty("atgSold");
    expect(row).not.toHaveProperty("atgHammerPrice");
  });

  it("reads a lot ATG never reported on as closed, with no result, once the auction has ended", async () => {
    const reader = {
      getSaleOwnerships: vi
        .fn()
        .mockResolvedValue(new Map([["ended", ownership("closed", "atg")]])),
      getLotResults: vi.fn().mockResolvedValue(new Map()),
    };
    const [row] = await withAtgLotStates(reader, [lot("l1", "ended")]);
    expect(row).toMatchObject({ atgClosed: true });
    expect(row).not.toHaveProperty("atgSold");
  });

  it("skips the lookup when no draft lot belongs to a sale", async () => {
    const reader = { getSaleOwnerships: vi.fn(), getLotResults: vi.fn() };
    const rows = [lot("l1", "s1", "active"), lot("l2", null)];

    expect(await withAtgLotStates(reader, rows)).toBe(rows);
    expect(await withAtgLotStates(null, rows)).toBe(rows);
    expect(reader.getSaleOwnerships).not.toHaveBeenCalled();
  });
});

describe("withAtgLotResults", () => {
  it("tags the lots of a live sale with whether ATG ended them, and of an ended sale with results", async () => {
    const reader = {
      getLotResults: vi.fn().mockResolvedValue(
        new Map([
          ["a", result("sold", "500.00")],
          ["b", result("open")],
        ]),
      ),
    };
    const live = await withAtgLotResults(reader, { id: "s", atgAuctionState: "live" }, [
      lot("a", "s"),
      lot("b", "s"),
    ]);
    expect(live.map((l) => [l.atgClosed, l.atgSold])).toEqual([
      [true, undefined],
      [false, undefined],
    ]);
    const ended = await withAtgLotResults(reader, { id: "s", atgAuctionState: "ended" }, [
      lot("a", "s"),
      lot("b", "s"),
    ]);
    expect(ended.map((l) => [l.atgClosed, l.atgSold, l.atgHammerPrice])).toEqual([
      [true, true, "500.00"],
      [true, undefined, undefined],
    ]);
  });

  it("leaves other sales alone", async () => {
    const reader = { getLotResults: vi.fn() };
    const lots = [lot("a", "s")];
    expect(await withAtgLotResults(reader, { id: "s" }, lots)).toBe(lots);
    expect(reader.getLotResults).not.toHaveBeenCalled();
  });
});

describe("withAtgLotsOfSales", () => {
  it("tags the lots of every ATG sale in one read, each by its own sale's state", async () => {
    const reader = {
      getLotResults: vi.fn().mockResolvedValue(new Map([["a", result("sold", "500.00")]])),
    };
    const rows = await withAtgLotsOfSales(
      reader,
      [
        { id: "live", atgAuctionState: "live" },
        { id: "ended", atgAuctionState: "ended" },
        { id: "lax" },
      ],
      [lot("a", "ended"), lot("b", "live"), lot("c", "lax")],
    );
    expect(reader.getLotResults).toHaveBeenCalledTimes(1);
    expect(reader.getLotResults).toHaveBeenCalledWith(["live", "ended"]);
    expect(rows.map((r) => [r.id, r.atgSaleState, r.atgClosed, r.atgHammerPrice])).toEqual([
      ["a", "ended", true, "500.00"],
      ["b", "live", false, undefined],
      ["c", undefined, undefined, undefined],
    ]);
  });
});

describe("lots still open when the auction is closed", () => {
  it.each([
    ["waiting, offered or unknown", result("open")],
    ["never polled", undefined],
  ])("%s: closed, with no sold flag and no hammer", async (_n, outcome) => {
    const reader = {
      getLotResults: vi.fn().mockResolvedValue(new Map(outcome ? [["a", outcome]] : [])),
    };
    const [row] = await withAtgLotResults(reader, { id: "s", atgAuctionState: "ended" }, [
      lot("a", "s"),
    ]);
    expect(row).toMatchObject({ atgSaleState: "ended", atgClosed: true });
    expect(row).not.toHaveProperty("atgSold");
    expect(row).not.toHaveProperty("atgHammerPrice");
  });

  it("still gives a decided lot its result", async () => {
    const reader = {
      getLotResults: vi.fn().mockResolvedValue(
        new Map([
          ["a", result("not_sold")],
          ["b", result("sold", "10.00")],
        ]),
      ),
    };
    const rows = await withAtgLotResults(reader, { id: "s", atgAuctionState: "ended" }, [
      lot("a", "s"),
      lot("b", "s"),
    ]);
    expect(rows.map((r) => [r.atgSold, r.atgHammerPrice])).toEqual([
      [false, undefined],
      [true, "10.00"],
    ]);
  });
});
