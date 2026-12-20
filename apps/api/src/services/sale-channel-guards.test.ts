import type { ISaleChannelReader } from "@auction/persistence/interfaces";
import {
  type AtgLotChannelState,
  type AtgRemoteStatus,
  type AtgSaleOwnershipSnapshot,
  type SaleStatus,
  resolveSaleSellingPlatform,
} from "@auction/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertCanCancelSaleOnAtg,
  assertCanPublishOnLax,
  assertCanSoftDeleteSaleOnAtg,
  assertLotMovableOnAtg,
} from "./sale-channel-guards.js";

// The snapshots below open on 1 Dec and close on 20 Dec 2026: read every guard on a day inside that
// window, so the outcome does not change with the date the suite runs.
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-12T10:00:00Z"), toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

function ownership(
  saleStatus: SaleStatus,
  atgRemoteStatus: AtgRemoteStatus | null,
  atgSoldLotCount = 0,
): AtgSaleOwnershipSnapshot {
  const atgLinked = atgRemoteStatus != null;
  return {
    saleStatus,
    atgRemoteStatus,
    atgLinked,
    atgSoldLotCount,
    atgLotCount: 0,
    atgEndedLotCount: 0,
    sellingPlatform: resolveSaleSellingPlatform({
      saleStatus,
      atgRemoteStatus,
      atgLinked,
      atgSoldLotCount,
    }),
    atgDistribution: "public_marketplace",
    saleStartTime: "2026-12-01T10:00:00.000Z",
    saleEndTime: "2026-12-20T10:00:00.000Z",
  };
}

function reader(
  sale: AtgSaleOwnershipSnapshot | null,
  lot: AtgLotChannelState = { linked: false, numberOfBids: 0, sold: false },
): ISaleChannelReader {
  return {
    getSaleOwnership: async () => sale,
    getSaleOwnerships: async () => new Map(sale ? [["s1", sale]] : []),
    getLotAtgState: async () => lot,
    getLotResults: async () => new Map(),
  };
}

const live = ownership("draft", "published");
const closedWithSales = ownership("draft", "closed", 2);
const closedNoSales = ownership("draft", "closed", 0);

describe("assertCanPublishOnLax", () => {
  it("allows free sales and skips when no reader is wired", async () => {
    expect(await assertCanPublishOnLax(reader(ownership("draft", null)), "s1")).toBeNull();
    expect(await assertCanPublishOnLax(reader(closedNoSales), "s1")).toBeNull();
    expect(await assertCanPublishOnLax(null, "s1")).toBeNull();
  });

  it("returns 404 for unknown sales", async () => {
    expect(await assertCanPublishOnLax(reader(null), "s1")).toMatchObject({ status: 404 });
  });

  it("explains why an ATG-owned sale cannot be published", async () => {
    expect(await assertCanPublishOnLax(reader(live), "s1")).toMatchObject({
      status: 409,
      code: "sale_on_atg",
      message: "Bidding is open on ATG. Close the ATG auction first.",
    });
    expect(await assertCanPublishOnLax(reader(closedWithSales), "s1")).toMatchObject({
      status: 409,
      code: "sale_on_atg",
      message: "Lots in this sale sold on ATG, so it stays as it is. Settle it by hand.",
    });
  });
});

describe("the refusal follows the state staff see", () => {
  const NOW = new Date("2026-12-12T10:00:00Z");
  const withTimes = (
    base: AtgSaleOwnershipSnapshot,
    startTime: string,
    endTime: string,
    extra: Partial<AtgSaleOwnershipSnapshot> = {},
  ): AtgSaleOwnershipSnapshot => ({
    ...base,
    saleStartTime: startTime,
    saleEndTime: endTime,
    atgLotCount: 10,
    atgLastPolledAt: "2026-12-12T09:58:00Z",
    ...extra,
  });
  const messageFor = async (snapshot: AtgSaleOwnershipSnapshot) => {
    vi.useFakeTimers({ now: NOW });
    try {
      return (await assertCanCancelSaleOnAtg(reader(snapshot), "s1"))?.message;
    } finally {
      vi.useRealTimers();
    }
  };

  it.each([
    [
      "before it opens",
      "2026-12-14T10:00:00Z",
      "2026-12-15T10:00:00Z",
      {},
      "This sale is published on ATG. Close the ATG auction first.",
    ],
    [
      "while bidding is open",
      "2026-12-10T10:00:00Z",
      "2026-12-13T19:00:00Z",
      {},
      "Bidding is open on ATG. Close the ATG auction first.",
    ],
    [
      "once every lot has ended",
      "2026-12-10T10:00:00Z",
      "2026-12-12T09:00:00Z",
      { atgEndedLotCount: 10 },
      "Bidding has finished on ATG. Close the ATG auction first.",
    ],
    [
      "when ATG no longer shows the auction as published",
      "2026-12-10T10:00:00Z",
      "2026-12-13T19:00:00Z",
      { atgRemotePublished: false },
      "ATG no longer shows this auction as published. Check it on ATG, then close it here.",
    ],
    [
      "when ATG no longer has the auction",
      "2026-12-10T10:00:00Z",
      "2026-12-13T19:00:00Z",
      { atgRemoteMissingAt: "2026-12-12T09:58:00Z" },
      "ATG no longer has this auction. Check it on ATG, then close it here.",
    ],
  ])("says so %s", async (_label, start, end, extra, message) => {
    expect(await messageFor(withTimes(live, start, end, extra))).toBe(message);
  });
});

describe("assertLotMovableOnAtg", () => {
  const linked = (state: Partial<AtgLotChannelState>): AtgLotChannelState => ({
    linked: true,
    numberOfBids: 0,
    sold: false,
    ...state,
  });

  it("allows lots without bids, unlinked lots, lots outside a sale and non-ATG sales", async () => {
    expect(await assertLotMovableOnAtg(reader(live, linked({})), "l1", "s1")).toBeNull();
    expect(await assertLotMovableOnAtg(reader(live), "l1", "s1")).toBeNull();
    expect(
      await assertLotMovableOnAtg(reader(live, linked({ sold: true })), "l1", null),
    ).toBeNull();
    expect(
      await assertLotMovableOnAtg(reader(closedNoSales, linked({ numberOfBids: 3 })), "l1", "s1"),
    ).toBeNull();
  });

  it("blocks lots with bids while the sale is ATG-owned", async () => {
    expect(
      await assertLotMovableOnAtg(reader(live, linked({ numberOfBids: 1 })), "l1", "s1"),
    ).toMatchObject({
      status: 409,
      code: "lot_on_atg",
      message: "This lot has bids on ATG. Close the ATG auction before you move or remove it.",
    });
  });

  it("blocks sold lots with a message that does not suggest closing ATG", async () => {
    expect(
      await assertLotMovableOnAtg(reader(closedWithSales, linked({ sold: true })), "l1", "s1"),
    ).toMatchObject({
      status: 409,
      code: "lot_on_atg",
      message: "This lot sold on ATG, so it stays with this sale. Settle it through ATG.",
    });
  });
});

describe.each([
  ["assertCanSoftDeleteSaleOnAtg", assertCanSoftDeleteSaleOnAtg],
  ["assertCanCancelSaleOnAtg", assertCanCancelSaleOnAtg],
] as const)("%s", (_name, guard) => {
  it("blocks ATG-owned sales", async () => {
    expect(await guard(reader(live), "s1")).toMatchObject({
      status: 409,
      code: "sale_on_atg",
      message: "Bidding is open on ATG. Close the ATG auction first.",
    });
    expect(await guard(reader(closedWithSales), "s1")).toMatchObject({
      message: "Lots in this sale sold on ATG, so it stays as it is. Settle it by hand.",
    });
  });

  it("allows free, LAX and unknown sales", async () => {
    expect(await guard(reader(closedNoSales), "s1")).toBeNull();
    expect(await guard(reader(ownership("scheduled", null)), "s1")).toBeNull();
    expect(await guard(reader(null), "s1")).toBeNull();
    expect(await guard(null, "s1")).toBeNull();
  });
});
