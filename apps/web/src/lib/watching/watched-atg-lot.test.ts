import type { WatchlistWithLotRow } from "@/lib/data/dto/dashboard-dtos";
import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { clearEndedWatched } from "./clear-ended";
import { reminderOptions } from "./watched-lot-reminder.vm";
import {
  type WatchedLotRowVm,
  buildWatchedLots,
  watchedLotsInView,
  withReminders,
} from "./watching.vm";

const NOW = new Date("2027-01-12T12:00:00.000Z");
const SALE_URL = "https://auctions.lax.bid/auctions/1/sale";

type Sale = NonNullable<WatchlistWithLotRow["atgSale"]>;

const listed = (
  times: { start?: string; end?: string } = {},
  over: Record<string, unknown> = {},
): Sale =>
  ({
    listing: "listed",
    status: "draft",
    sellingPlatform: "atg",
    atgAuctionState: "live",
    atgDistribution: "public_marketplace",
    atgBiddingClosed: false,
    atgWhiteLabelUrl: SALE_URL,
    startTime: new Date(times.start ?? "2027-01-10T18:00:00Z"),
    endTime: new Date(times.end ?? "2027-01-19T19:00:00Z"),
    ...over,
  }) as Sale;

function lot(overrides: Record<string, unknown> = {}): Lot {
  return {
    id: "harbour",
    saleId: "sale-1",
    lotNumber: 12,
    title: "Harbour at Dusk",
    images: [],
    startingPrice: "500",
    currentPrice: "9999",
    status: "draft",
    atgSaleState: "live",
    atgClosed: false,
    startTime: new Date("2027-01-10T18:00:00Z"),
    endTime: new Date("2027-01-19T19:00:00Z"),
    winnerId: null,
    marketingDetails: { estimate: { low: "2000", high: "3000", currency: "GBP" } },
    ...overrides,
  } as unknown as Lot;
}

function build(sale: Sale, l: Lot = lot()): WatchedLotRowVm {
  const [row] = buildWatchedLots({
    rows: [{ watchlistId: "w1", lotId: l.id, createdAt: NOW, lot: l, atgSale: sale }],
    bids: [],
    userId: "me",
    partnerSaleHref: (s) => s.atgWhiteLabelUrl ?? "https://auctions.lax.bid/",
    now: NOW,
  });
  if (!row) throw new Error("no row");
  return row;
}

const said = (row: WatchedLotRowVm) => [
  row.standing.label,
  row.moment,
  row.figure?.value,
  row.figure?.label,
  row.partnerLink?.label,
  row.ended,
];

describe("a watched lot in a partner sale", () => {
  const before = { start: "2027-01-17T18:00:00Z" };
  const closing = { end: "2027-01-12T11:00:00Z" };
  const ended = { atgAuctionState: "ended", atgBiddingClosed: true };

  it.each([
    [
      "before bidding opens",
      listed(before),
      lot({ startTime: new Date(before.start) }),
      ["On ATG", "opens Sun 17 Jan", "£2,000–3,000", "estimate", "Register on ATG", false],
    ],
    [
      "live",
      listed(),
      lot(),
      [
        "Live on ATG",
        "lots close from Tue 19 Jan, 19:00 GMT",
        "£2,000–3,000",
        "estimate",
        "Bid on ATG",
        false,
      ],
    ],
    [
      "closing",
      listed(closing),
      lot(),
      [
        "Closing now",
        "closing on ATG",
        "£2,000–3,000",
        "estimate",
        "Watch the closing on ATG",
        false,
      ],
    ],
    [
      "finished, results pending",
      listed(closing, { atgBiddingClosed: true }),
      lot({ endTime: new Date(closing.end) }),
      ["Closed", "closed Tue 12 Jan", "–", "results to follow", undefined, true],
    ],
    [
      "sold",
      listed(closing, ended),
      lot({
        atgSaleState: "ended",
        atgSold: true,
        atgHammerPrice: "1200",
        endTime: new Date(closing.end),
      }),
      ["Sold on ATG", "closed Tue 12 Jan", "£1,200", "hammer price", undefined, true],
    ],
    [
      "not sold",
      listed(closing, ended),
      lot({ atgSaleState: "ended", atgSold: false, endTime: new Date(closing.end) }),
      ["Not sold", "closed Tue 12 Jan", "–", "not sold", undefined, true],
    ],
    [
      "closed with no result",
      listed(closing, ended),
      lot({ atgSaleState: "ended", endTime: new Date(closing.end) }),
      ["Closed", "closed Tue 12 Jan", "–", "result on ATG", undefined, true],
    ],
    [
      "no longer shown",
      { listing: "no_longer_shown" } as Sale,
      lot({ atgSaleState: undefined }),
      ["Closed", "this sale is no longer shown", "–", "result on ATG", undefined, true],
    ],
    [
      "unreadable facts",
      { listing: "unreadable" } as Sale,
      lot(),
      ["On ATG", "", undefined, undefined, undefined, false],
    ],
    [
      "a lot without its tags",
      listed(),
      lot({ atgSaleState: undefined }),
      ["On ATG", "", undefined, undefined, undefined, false],
    ],
  ])("reads %s", (_name, sale, l, expected) => {
    const row = build(sale, l);
    expect(said(row)).toEqual(expected);
    expect(row.standing.tone).toBe("neutral");
  });

  it("shows the starting bid without an estimate, never the current price", () => {
    const row = build(listed(), lot({ marketingDetails: {} }));
    expect(row.figure).toEqual({ value: "£500", label: "starting bid" });
  });

  it("links to the sale's partner page, and the row to the lot page", () => {
    const row = build(listed());
    expect(row.partnerLink?.href).toBe(SALE_URL);
    expect(row.href).toContain("/lot");
    expect(build({ listing: "no_longer_shown" }).href).toBeNull();
  });

  it("reads a withdrawn lot as withdrawn, with no link", () => {
    const [row] = buildWatchedLots({
      rows: [
        {
          watchlistId: "w1",
          lotId: "harbour",
          createdAt: NOW,
          lot: lot({ status: "cancelled", atgSaleState: undefined }),
        },
      ],
      bids: [],
      userId: "me",
      now: NOW,
    });
    expect(row && said(row)).toEqual(["Withdrawn", "", "–", "withdrawn", undefined, true]);
  });

  it("files finished lots after the open ones", () => {
    const rows = [
      {
        ...build(listed({}, { atgAuctionState: "ended" }), lot({ atgSaleState: "ended" })),
        lotId: "done",
      },
      { ...build(listed()), lotId: "open" },
    ];
    expect(watchedLotsInView(rows, "", "closing").map((r) => r.lotId)).toEqual(["open", "done"]);
  });

  it("drops an hour-before reminder from the row, and keeps the others", () => {
    const reminder = (kind: "hour_before_close" | "day_before_close") =>
      withReminders([build(listed())], [{ lotId: "harbour", kind, note: null, sentAt: null }])[0]
        ?.reminder;
    expect(reminder("hour_before_close")).toBeNull();
    expect(reminder("day_before_close")?.kind).toBe("day_before_close");
  });

  it("offers two reminder times, in the partner sale's words", () => {
    const options = reminderOptions(build(listed(before), lot()), NOW);
    expect(options.map((o) => o.label)).toEqual([
      "When bidding opens",
      "1 day before lots start closing",
    ]);
  });

  it("is cleared with the ended lots by the same rule, though the record stays a draft", async () => {
    const removed: string[] = [];
    const row = (id: string, sale: Sale, l: Lot) => ({ lotId: id, lot: l, atgSale: sale });
    const result = await clearEndedWatched({
      list: async () => [
        row("open", listed({ end: "2099-01-19T19:00:00Z" }), lot()),
        row("hidden", { listing: "no_longer_shown" }, lot({ atgSaleState: undefined })),
      ],
      remove: async (id) => removed.push(id) > 0,
    });
    expect(result.ok).toBe(true);
    expect(removed).toEqual(["hidden"]);
  });
});
