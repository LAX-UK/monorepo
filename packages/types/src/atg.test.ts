import { describe, expect, it } from "vitest";
import {
  ATG_AUCTION_TYPE_AVAILABLE,
  type AtgRemoteStatus,
  atgCloseAdvice,
  atgLotOutcome,
  atgLotSellingBadge,
  atgLotStatusLabel,
  atgOpenLotCount,
  atgReadinessBlockers,
  atgSaleSellingBadge,
  canChangeAtgAuctionType,
  canChangeAtgDistribution,
  canPublishSaleOnLax,
  canPushOrPublishSaleOnAtg,
  isAtgAuctionTypeAvailable,
  isAtgBiddingEnded,
  isLotOnAtg,
  isSaleOnAtg,
  resolveSaleSellingPlatform,
  toAtgSaleSellingSummary,
} from "./atg.js";
import type { SaleStatus } from "./sale.js";

type Row = {
  saleStatus: SaleStatus;
  atgRemoteStatus: AtgRemoteStatus | null;
  atgLinked: boolean;
  atgSoldLotCount: number;
  expected: ReturnType<typeof resolveSaleSellingPlatform>;
  laxPublish: boolean;
  atgPush: boolean;
};

const rows: Row[] = [
  {
    saleStatus: "draft",
    atgRemoteStatus: null,
    atgLinked: false,
    atgSoldLotCount: 0,
    expected: "free",
    laxPublish: true,
    atgPush: true,
  },
  {
    saleStatus: "draft",
    atgRemoteStatus: "created",
    atgLinked: true,
    atgSoldLotCount: 0,
    expected: "free",
    laxPublish: true,
    atgPush: true,
  },
  {
    saleStatus: "draft",
    atgRemoteStatus: "closed",
    atgLinked: true,
    atgSoldLotCount: 0,
    expected: "free",
    laxPublish: true,
    atgPush: true,
  },
  {
    saleStatus: "draft",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgSoldLotCount: 0,
    expected: "atg",
    laxPublish: false,
    atgPush: true,
  },
  {
    saleStatus: "draft",
    atgRemoteStatus: "published",
    atgLinked: false,
    atgSoldLotCount: 0,
    expected: "free",
    laxPublish: true,
    atgPush: true,
  },
  {
    saleStatus: "draft",
    atgRemoteStatus: "closed",
    atgLinked: true,
    atgSoldLotCount: 2,
    expected: "atg",
    laxPublish: false,
    atgPush: true,
  },
  {
    saleStatus: "scheduled",
    atgRemoteStatus: null,
    atgLinked: false,
    atgSoldLotCount: 0,
    expected: "lax",
    laxPublish: false,
    atgPush: false,
  },
  {
    saleStatus: "active",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgSoldLotCount: 1,
    expected: "lax",
    laxPublish: false,
    atgPush: false,
  },
  {
    saleStatus: "ended",
    atgRemoteStatus: null,
    atgLinked: false,
    atgSoldLotCount: 0,
    expected: "lax",
    laxPublish: false,
    atgPush: false,
  },
  {
    saleStatus: "cancelled",
    atgRemoteStatus: "published",
    atgLinked: true,
    atgSoldLotCount: 0,
    expected: "cancelled",
    laxPublish: false,
    atgPush: false,
  },
];

describe("resolveSaleSellingPlatform", () => {
  it.each(rows)(
    "$saleStatus / ATG $atgRemoteStatus / sold $atgSoldLotCount => $expected",
    ({
      saleStatus,
      atgRemoteStatus,
      atgLinked,
      atgSoldLotCount,
      expected,
      laxPublish,
      atgPush,
    }) => {
      const state = resolveSaleSellingPlatform({
        saleStatus,
        atgRemoteStatus,
        atgLinked,
        atgSoldLotCount,
      });
      expect(state).toBe(expected);
      expect(canPublishSaleOnLax(state)).toBe(laxPublish);
      expect(canPushOrPublishSaleOnAtg(state)).toBe(atgPush);
    },
  );
});

describe("atgLotStatusLabel", () => {
  it.each([
    [0, "Not yet offered"],
    [1, "Offered"],
    [2, "Not sold"],
    [4, "Sold"],
    ["0", "Not yet offered"],
    ["4", "Sold"],
  ])("labels documented code %s", (code, label) => {
    expect(atgLotStatusLabel(code)).toBe(label);
  });

  it("returns null for missing and undocumented codes", () => {
    expect(atgLotStatusLabel(null)).toBeNull();
    expect(atgLotStatusLabel(undefined)).toBeNull();
    expect(atgLotStatusLabel("")).toBeNull();
    expect(atgLotStatusLabel(3)).toBeNull();
    expect(atgLotStatusLabel("7")).toBeNull();
    expect(atgLotStatusLabel("Sold")).toBeNull();
  });
});

describe("ATG settings locks", () => {
  it("fixes the auction type once ATG has the auction", () => {
    expect(canChangeAtgAuctionType({ linked: false })).toBe(true);
    expect(canChangeAtgAuctionType({ linked: true })).toBe(false);
  });

  it("fixes distribution once published or closed", () => {
    expect(canChangeAtgDistribution({ remoteStatus: null })).toBe(true);
    expect(canChangeAtgDistribution({ remoteStatus: "created" })).toBe(true);
    expect(canChangeAtgDistribution({ remoteStatus: "published" })).toBe(false);
    expect(canChangeAtgDistribution({ remoteStatus: "closed" })).toBe(false);
  });
});

describe("atgReadinessBlockers", () => {
  it("lists ownership, missing numbers by lot title, and uncertain creates", () => {
    expect(
      atgReadinessBlockers({
        sellingPlatform: "lax",
        saleCancelled: true,
        lastError: "ATG did not confirm the new auction (timeout). Check the ATG admin.",
        lots: [
          { lotNumber: null, title: "Garden study" },
          { lotNumber: 2, title: "Cornish coast" },
        ],
      }),
    ).toEqual([
      "This sale is published on lax.bid. Unpublish it there first.",
      "This sale is cancelled in LAX.",
      "“Garden study” needs a lot number.",
      "The last create may have reached ATG. Check Toolbox before pushing again.",
    ]);
  });

  it("is empty when the sale can be prepared", () => {
    expect(
      atgReadinessBlockers({
        sellingPlatform: "free",
        saleCancelled: false,
        lastError: null,
        lots: [{ lotNumber: 1, title: "Harbour at dusk" }],
      }),
    ).toEqual([]);
  });

  it("names up to three unnumbered lots, then counts the rest", () => {
    const blockers = (titles: string[]) =>
      atgReadinessBlockers({
        sellingPlatform: "free",
        saleCancelled: false,
        lastError: null,
        lots: titles.map((title) => ({ lotNumber: null, title })),
      });
    expect(blockers(["A", "B"])).toEqual(["“A” and “B” need lot numbers."]);
    expect(blockers(["A", "B", "C", "D", "E"])).toEqual([
      "“A”, “B”, “C” and 2 more need lot numbers.",
    ]);
  });
});

describe("selling badges", () => {
  type BadgeRow = {
    name: string;
    saleStatus: SaleStatus;
    atgRemoteStatus: AtgRemoteStatus | null;
    atgLinked: boolean;
    atgSoldLotCount: number;
    atgApprovedAt?: string | null;
    label: string | null;
    platform?: "lax" | "atg";
  };
  const APPROVED = "2026-10-20T10:00:00.000Z";
  const free = { atgRemoteStatus: null, atgLinked: false, atgSoldLotCount: 0 } as const;
  const linked = (atgRemoteStatus: AtgRemoteStatus, atgSoldLotCount = 0) =>
    ({ atgRemoteStatus, atgLinked: true, atgSoldLotCount }) as const;
  const badgeRows: BadgeRow[] = [
    { name: "unlinked draft (free)", saleStatus: "draft", ...free, label: null },
    {
      name: "scheduled on lax.bid",
      saleStatus: "scheduled",
      ...free,
      label: "lax.bid",
      platform: "lax",
    },
    { name: "active on lax.bid", saleStatus: "active", ...free, label: "lax.bid", platform: "lax" },
    { name: "ended on lax.bid", saleStatus: "ended", ...free, label: "lax.bid", platform: "lax" },
    {
      name: "lax.bid wins over a stale ATG draft",
      saleStatus: "scheduled",
      ...linked("created"),
      label: "lax.bid",
      platform: "lax",
    },
    {
      name: "ATG draft",
      saleStatus: "draft",
      ...linked("created"),
      label: "ATG · Draft",
      platform: "atg",
    },
    {
      name: "ATG draft approved in Toolbox",
      saleStatus: "draft",
      ...linked("created"),
      atgApprovedAt: APPROVED,
      label: "ATG · Approved",
      platform: "atg",
    },
    {
      name: "ATG approved status",
      saleStatus: "draft",
      ...linked("approved"),
      label: "ATG · Approved",
      platform: "atg",
    },
    {
      name: "ATG live",
      saleStatus: "draft",
      ...linked("published"),
      atgApprovedAt: APPROVED,
      label: "ATG · Live",
      platform: "atg",
    },
    {
      name: "ATG ended with sales",
      saleStatus: "draft",
      ...linked("closed", 2),
      label: "ATG · Ended",
      platform: "atg",
    },
    {
      name: "ATG closed with nothing sold (free again)",
      saleStatus: "draft",
      ...linked("closed"),
      label: "ATG · Closed",
      platform: "atg",
    },
    { name: "cancelled", saleStatus: "cancelled", ...free, label: null },
    {
      name: "cancelled with an ATG draft",
      saleStatus: "cancelled",
      ...linked("created"),
      label: null,
    },
  ];

  it.each(badgeRows)("$name → $label", (row) => {
    const summary = toAtgSaleSellingSummary({ ...row, atgApprovedAt: row.atgApprovedAt ?? null });
    expect(summary.sellingPlatform).toBe(resolveSaleSellingPlatform(row));
    const badge = atgSaleSellingBadge(summary);
    expect(badge?.label ?? null).toBe(row.label);
    expect(badge?.platform).toBe(row.platform);
    if (badge) expect(badge.description.length).toBeGreaterThan(0);
    expect(isSaleOnAtg(summary)).toBe(row.platform === "atg");
  });

  const atgSale = toAtgSaleSellingSummary({
    saleStatus: "draft",
    ...linked("published"),
    atgApprovedAt: null,
  });
  const laxSale = toAtgSaleSellingSummary({ saleStatus: "active", ...free, atgApprovedAt: null });
  const linkedLot = { remoteStatus: null, lastError: null, sold: null, numberOfBids: null };

  it("explains that lax.bid actions are disabled on ATG-owned sales", () => {
    const live = atgSaleSellingBadge(atgSale);
    expect(live?.description).toContain("auctions.lax.bid");
    expect(live?.description).toContain("Publish, cancel and delete are disabled here.");
  });

  it.each([
    ["0", "On ATG · Not yet offered"],
    ["1", "On ATG · Offered"],
    ["2", "On ATG · Not sold"],
    ["4", "On ATG · Sold"],
    [null, "On ATG"],
  ])("labels an ATG lot with status %s as %s", (remoteStatus, label) => {
    const badge = atgLotSellingBadge({
      saleId: "s1",
      sale: atgSale,
      lot: { ...linkedLot, remoteStatus },
    });
    expect(badge).toMatchObject({ platform: "atg", label });
  });

  it("shows sync errors, lax.bid lots, and nothing otherwise", () => {
    expect(
      atgLotSellingBadge({
        saleId: "s1",
        sale: atgSale,
        lot: { ...linkedLot, remoteStatus: "1", lastError: "ATG 500" },
      })?.label,
    ).toBe("On ATG · Sync error");
    expect(atgLotSellingBadge({ saleId: "s1", sale: laxSale, lot: null })).toMatchObject({
      platform: "lax",
      label: "lax.bid",
    });
    expect(atgLotSellingBadge({ saleId: null, sale: null, lot: null })).toBeNull();
    expect(atgLotSellingBadge({ saleId: "s1", sale: atgSale, lot: null })).toBeNull();
    const cancelled = { ...atgSale, sellingPlatform: "cancelled" as const };
    expect(atgLotSellingBadge({ saleId: "s1", sale: cancelled, lot: linkedLot })).toBeNull();
  });

  it("marks list rows only when the header shows an ATG badge", () => {
    expect(isLotOnAtg({ saleId: "s1", sale: atgSale, lot: linkedLot })).toBe(true);
    expect(isLotOnAtg({ saleId: "s1", sale: laxSale, lot: linkedLot })).toBe(false);
    expect(isLotOnAtg({ saleId: "s1", sale: atgSale, lot: null })).toBe(false);
    expect(isLotOnAtg(null)).toBe(false);
    expect(isSaleOnAtg(undefined)).toBe(false);
  });
});

describe("ATG auction type availability", () => {
  it("offers Timed and holds Live back until ATG confirms its live fees", () => {
    expect(isAtgAuctionTypeAvailable("Timed")).toBe(true);
    expect(isAtgAuctionTypeAvailable("Live")).toBe(false);
    expect(Object.keys(ATG_AUCTION_TYPE_AVAILABLE)).toEqual(["Timed", "Live"]);
  });
});

describe("ATG lot outcome and close advice", () => {
  it("reads polled lots as open, sold or not sold", () => {
    expect(atgLotOutcome({ remoteStatus: null, sold: null })).toBe("open");
    expect(atgLotOutcome({ remoteStatus: "0", sold: false })).toBe("open");
    expect(atgLotOutcome({ remoteStatus: "1", sold: null })).toBe("open");
    expect(atgLotOutcome({ remoteStatus: "2", sold: false })).toBe("not_sold");
    expect(atgLotOutcome({ remoteStatus: "4", sold: null })).toBe("sold");
    expect(atgLotOutcome({ remoteStatus: "1", sold: true })).toBe("sold");
  });

  it("is over only when every lot has ended, and never for no lots", () => {
    expect(isAtgBiddingEnded([])).toBe(false);
    expect(
      isAtgBiddingEnded([
        { remoteStatus: "4", sold: true },
        { remoteStatus: "1", sold: null },
      ]),
    ).toBe(false);
    expect(
      isAtgBiddingEnded([
        { remoteStatus: "4", sold: true },
        { remoteStatus: "2", sold: false },
      ]),
    ).toBe(true);
  });

  const lot = (
    remoteStatus: string | null,
    atgLotId: string | null = "a",
    lotNumber: number | null = null,
  ) =>
    ({
      remoteStatus,
      sold: remoteStatus === "4",
      atgLotId,
      lotNumber,
      title: `Title ${remoteStatus}`,
    }) as never;
  const row = (endTimeUtc: string | null) => ({ endTimeUtc }) as never;
  const saleEndsAt = "2026-12-13T19:00:00Z";
  const at = (iso: string) => new Date(iso);
  const published = { remoteStatus: "published" as const, results: [], saleEndsAt };

  it("is ready once every sent lot has ended, with the last lot's time", () => {
    const advice = atgCloseAdvice(
      {
        ...published,
        lots: [lot("4"), lot("2"), lot("0", null)],
        results: [row("2026-12-13T19:10:00Z"), row("2026-12-13T19:42:00Z"), row(null)],
      },
      at("2026-12-13T19:50:00Z"),
    );
    expect(advice).toMatchObject({
      kind: "ready",
      sentCount: 2,
      endedCount: 2,
      lastLotEndedAt: "2026-12-13T19:42:00.000Z",
    });
  });

  it("only informs while lots are closing", () => {
    const advice = atgCloseAdvice(
      {
        ...published,
        lots: [lot("4"), lot("1"), lot("0")],
        results: [row("2026-12-13T19:05:00Z")],
      },
      at("2026-12-13T19:10:00Z"),
    );
    expect(advice).toMatchObject({ kind: "progress", sentCount: 3, endedCount: 1 });
  });

  it("a slow normal close is not a stall: a lot ended 15 minutes ago, long after the sale end", () => {
    const advice = atgCloseAdvice(
      { ...published, lots: [lot("4"), lot("1")], results: [row("2026-12-13T20:05:00Z")] },
      at("2026-12-13T20:20:00Z"),
    );
    expect(advice?.kind).toBe("progress");
  });

  it("a real stall: nothing has ended for over 30 minutes, so staff are asked to check", () => {
    const view = {
      ...published,
      lots: [lot("4"), lot("1", "a", 3)],
      results: [row("2026-12-13T19:40:00Z")],
    };
    expect(atgCloseAdvice(view, at("2026-12-13T20:10:00Z"))?.kind).toBe("progress");
    expect(atgCloseAdvice(view, at("2026-12-13T20:11:00Z"))).toMatchObject({
      kind: "check",
      stalledLots: [{ lotNumber: 3, title: "Title 1" }],
      unknownStatusLots: [],
    });
  });

  it("measures the stall from the sale end when no lot end has a time", () => {
    const view = { ...published, lots: [lot("4"), lot("1")] };
    expect(atgCloseAdvice(view, at("2026-12-13T19:30:00Z"))?.kind).toBe("progress");
    expect(atgCloseAdvice(view, at("2026-12-13T19:31:00Z"))?.kind).toBe("check");
  });

  it("asks to check when every open lot has a status LAX does not know", () => {
    const advice = atgCloseAdvice(
      {
        ...published,
        lots: [lot("4"), lot("9", "a", 9), lot("7", "a", 7)],
        results: [row("2026-12-13T19:10:00Z")],
      },
      at("2026-12-13T19:20:00Z"),
    );
    expect(advice).toMatchObject({
      kind: "check",
      unknownStatusLots: [
        { lotNumber: 9, title: "Title 9" },
        { lotNumber: 7, title: "Title 7" },
      ],
      stalledLots: [],
    });
  });

  it("a lot with a null status is not read yet: never unrecognised", () => {
    const advice = atgCloseAdvice(
      {
        ...published,
        lots: [lot("4"), lot(null, "a", 8), lot(null, "a", 9)],
        results: [row("2026-12-13T19:00:00Z")],
      },
      at("2026-12-13T19:50:00Z"),
    );
    expect(advice).toMatchObject({ kind: "check", unknownStatusLots: [] });
    expect(advice?.stalledLots).toHaveLength(2);
  });

  it("an unpolled lot before the sale opens or ends says nothing, and check waits for the sale end", () => {
    const view = { ...published, lots: [lot(null), lot(null)] };
    expect(atgCloseAdvice(view, at("2026-12-12T10:00:00Z"))).toBeNull();
    const early = {
      ...published,
      lots: [lot("4"), lot("9", "a", 3)],
      results: [row("2026-12-13T17:00:00Z")],
    };
    expect(atgCloseAdvice(early, at("2026-12-13T18:30:00Z"))?.kind).toBe("progress");
  });

  it("says nothing before any lot has ended, or unless the auction is published", () => {
    const now = at("2026-12-13T20:00:00Z");
    expect(atgCloseAdvice({ ...published, lots: [lot("1"), lot("0")] }, now)).toBeNull();
    expect(
      atgCloseAdvice({ ...published, remoteStatus: "closed", lots: [lot("2")] }, now),
    ).toBeNull();
    expect(atgCloseAdvice({ ...published, lots: [] }, now)).toBeNull();
  });

  it("counts the lots still open", () => {
    expect(atgOpenLotCount([lot("4"), lot("1"), lot("0"), lot("0", null)])).toBe(2);
  });
});
