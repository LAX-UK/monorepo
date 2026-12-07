import type { InvoicedSalePrice, SaleResultLotRow } from "@auction/persistence/interfaces";
import type { Sale } from "@auction/types";
import { describe, expect, it, vi } from "vitest";
import { SaleResultsSummaryService } from "./sale-results-summary.service.js";

const NOW = new Date("2026-11-01T12:00:00Z");
const CLOSE = new Date("2026-10-31T18:00:00Z");

const sale = (overrides: Partial<Sale> = {}) =>
  ({
    id: "s1",
    status: "ended",
    endTime: CLOSE,
    buyerPremiumTiers: null,
    ...overrides,
  }) as Sale;

const row = (id: string, overrides: Partial<SaleResultLotRow> = {}): SaleResultLotRow => ({
  id,
  saleId: "s1",
  lotNumber: null,
  title: `Title ${id}`,
  images: [],
  status: "ended",
  currentPrice: "1000.00",
  buyerPremiumRate: "0.25",
  hasWinner: true,
  resultPending: false,
  endTime: CLOSE,
  extendedUntil: null,
  ...overrides,
});

function service(
  rowsBySale: Record<string, SaleResultLotRow[]>,
  atg: Record<string, "sold" | "not_sold" | "open"> = {},
  invoiced: Record<string, InvoicedSalePrice> = {},
) {
  const lots = {
    listBySaleIds: vi.fn(
      async (ids: string[]) =>
        new Map(ids.filter((id) => rowsBySale[id]).map((id) => [id, rowsBySale[id] ?? []])),
    ),
  };
  const channel = {
    getLotResults: vi.fn(
      async () =>
        new Map(
          Object.entries(atg).map(([id, outcome]) => [
            id,
            { outcome, hammerPrice: outcome === "sold" ? "9200.00" : null, numberOfBids: 0 },
          ]),
        ),
    ),
  };
  const invoices = {
    findInvoicedSalePrices: vi.fn(
      async (ids: readonly string[]) =>
        new Map(ids.flatMap((id) => (invoiced[id] ? [[id, invoiced[id]] as const] : []))),
    ),
  };
  return {
    svc: new SaleResultsSummaryService(lots, channel, invoices, () => NOW),
    lots,
    channel,
    invoices,
  };
}

describe("SaleResultsSummaryService", () => {
  it("summarises an ended sale with the buyer's premium", async () => {
    const { svc } = service({
      s1: [row("a"), row("b", { currentPrice: "4000.00" }), row("c", { hasWinner: false })],
    });
    const summaries = await svc.summarise([sale()]);
    expect(summaries.get("s1")).toMatchObject({
      state: "final",
      lotCount: 3,
      soldCount: 2,
      currency: "GBP",
      totalWithPremium: "6250.00",
      topLot: { lotId: "b", priceWithPremium: "5000.00" },
      endedAt: CLOSE.toISOString(),
    });
  });

  it("uses the sale's bands for a lot without its own premium, slice by slice", async () => {
    const { svc } = service({
      s1: [row("a", { currentPrice: "600000.00", buyerPremiumRate: null })],
    });
    const tiers = [
      { hammerThresholdMinor: 0, rate: "0.15" },
      { hammerThresholdMinor: 50_000_000, rate: "0.10" },
    ];
    const summaries = await svc.summarise([sale({ buyerPremiumTiers: tiers })]);
    expect(summaries.get("s1")).toMatchObject({ totalWithPremium: "685000.00" });
  });

  it("charges a lot's own premium over the sale's bands", async () => {
    const { svc } = service({ s1: [row("a", { currentPrice: "1000.00" })] });
    const tiers = [{ hammerThresholdMinor: 0, rate: "0.10" }];
    const summaries = await svc.summarise([sale({ buyerPremiumTiers: tiers })]);
    expect(summaries.get("s1")).toMatchObject({ totalWithPremium: "1250.00" });
  });

  it("totals an invoiced lot at what its invoice charged, in one read for every sale", async () => {
    // Invoiced before clause 11 at 10% on the whole hammer; today's bands would give £85,000.
    const { svc, invoices } = service(
      {
        s1: [row("a", { currentPrice: "600000.00", buyerPremiumRate: null }), row("b")],
        s2: [row("c", { saleId: "s2" }), row("d", { saleId: "s2", hasWinner: false })],
      },
      {},
      { a: { hammerPence: 60_000_000, premiumPence: 6_000_000, pricingPolicyId: "tiered:x" } },
    );
    const tiers = [
      { hammerThresholdMinor: 0, rate: "0.15" },
      { hammerThresholdMinor: 50_000_000, rate: "0.10" },
    ];
    const summaries = await svc.summarise([sale({ buyerPremiumTiers: tiers }), sale({ id: "s2" })]);
    expect(summaries.get("s1")).toMatchObject({
      totalWithPremium: "661250.00",
      topLot: { lotId: "a", priceWithPremium: "660000.00" },
    });
    expect(invoices.findInvoicedSalePrices).toHaveBeenCalledTimes(1);
    expect(invoices.findInvoicedSalePrices).toHaveBeenCalledWith(["a", "b", "c"]);
  });

  it("lists the top lots with the same premium-inclusive prices as the total, in minor units", async () => {
    const tiers = [
      { hammerThresholdMinor: 0, rate: "0.15" },
      { hammerThresholdMinor: 50_000_000, rate: "0.10" },
    ];
    const { svc } = service(
      {
        s1: [
          row("big", { lotNumber: 3, currentPrice: "600000.00", buyerPremiumRate: null }),
          row("own", { lotNumber: 1, currentPrice: "1000.00" }),
          row("band", { lotNumber: 2, currentPrice: "2000.00", buyerPremiumRate: null }),
          row("invoiced", { lotNumber: 4, currentPrice: "1500.00", buyerPremiumRate: null }),
          row("unsold", { lotNumber: 5, hasWinner: false, currentPrice: "9000000.00" }),
        ],
      },
      {},
      { invoiced: { hammerPence: 150_000, premiumPence: 15_000, pricingPolicyId: "tiered:x" } },
    );
    const summary = (await svc.summarise([sale({ buyerPremiumTiers: tiers })])).get("s1");
    expect(summary).toMatchObject({ state: "final", totalWithPremium: "690200.00" });
    if (summary?.state !== "final") throw new Error("expected a final summary");
    expect(summary.topLots.map((l) => [l.lotId, l.price?.amountMinor])).toEqual([
      ["big", 68_500_000],
      ["band", 230_000],
      ["invoiced", 165_000],
      ["own", 125_000],
    ]);
    expect(summary.topLot?.lotId).toBe("big");
  });

  it("lists the primary picture key as stored, and does no media work", async () => {
    const { svc } = service({
      s1: [row("a", { images: ["a1", "a2"] }), row("b")],
    });
    const summary = (await svc.summarise([sale()])).get("s1");
    expect(summary).toMatchObject({
      topLots: [
        { lotId: "a", images: ["a1"] },
        { lotId: "b", images: [] },
      ],
    });
  });

  it("never lists a lot withdrawn or voided on LAX, even when ATG sold it", async () => {
    const draft = { status: "draft" as const, hasWinner: false };
    const { svc } = service(
      {
        s1: [
          row("ok", { ...draft, lotNumber: 1 }),
          row("withdrawn", { status: "cancelled", hasWinner: false, lotNumber: 2 }),
          row("voided", { status: "voided", hasWinner: false, lotNumber: 3 }),
        ],
      },
      { ok: "sold", withdrawn: "sold", voided: "sold" },
    );
    const summary = (
      await svc.summarise([
        sale({
          status: "draft",
          sellingPlatform: "atg",
          atgAuctionState: "ended",
          atgDistribution: "public_marketplace",
        }),
      ])
    ).get("s1");
    expect(summary).toMatchObject({ soldCount: 3, topLots: [{ lotId: "ok" }] });
    expect(summary?.state === "final" && summary.topLots).toHaveLength(1);
  });

  it("lists the lots of an ATG sale with no price and marks it sold at LAX Auctions", async () => {
    const draft = { status: "draft" as const, hasWinner: false, currentPrice: "4500.00" };
    const { svc } = service(
      {
        s1: [
          row("b", { ...draft, lotNumber: 2 }),
          row("a", { ...draft, lotNumber: 1 }),
          row("u", { ...draft, lotNumber: 3 }),
        ],
      },
      { a: "sold", b: "sold", u: "not_sold" },
    );
    const summaries = await svc.summarise([
      sale({
        status: "draft",
        sellingPlatform: "atg",
        atgAuctionState: "ended",
        atgDistribution: "public_marketplace",
      }),
    ]);
    expect(summaries.get("s1")).toMatchObject({
      soldAtLaxAuctions: true,
      topLots: [
        { lotId: "a", price: null },
        { lotId: "b", price: null },
      ],
    });
  });

  it("is finalising while a lot is still in a soft-close extension", async () => {
    const { svc } = service({
      s1: [
        row("a"),
        row("b", { status: "active", extendedUntil: new Date("2026-11-01T12:03:00Z") }),
      ],
    });
    const summaries = await svc.summarise([sale()]);
    expect(summaries.get("s1")).toEqual({ state: "finalising", pendingLotCount: 1 });
  });

  it("leaves out sales that have not ended and reads nothing for them", async () => {
    const { svc, lots } = service({ s1: [row("a")] });
    const summaries = await svc.summarise([
      sale({ status: "active" }),
      sale({ status: "scheduled" }),
    ]);
    expect(summaries.size).toBe(0);
    expect(lots.listBySaleIds).not.toHaveBeenCalled();
  });

  it("reads all lots of all due sales in one query", async () => {
    const { svc, lots } = service({ s1: [row("a")], s2: [row("b", { saleId: "s2" })] });
    await svc.summarise([sale(), sale({ id: "s2" })]);
    expect(lots.listBySaleIds).toHaveBeenCalledTimes(1);
    expect(lots.listBySaleIds).toHaveBeenCalledWith(["s1", "s2"]);
  });

  it("counts the lots sold on ATG for an ATG-owned sale", async () => {
    const { svc, channel } = service(
      {
        s1: [
          row("a", { status: "draft", hasWinner: false }),
          row("b", { status: "draft", hasWinner: false }),
        ],
      },
      { a: "sold", b: "not_sold" },
    );
    const summaries = await svc.summarise([
      sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }),
    ]);
    expect(channel.getLotResults).toHaveBeenCalledTimes(1);
    expect(channel.getLotResults).toHaveBeenCalledWith(["s1"]);
    expect(summaries.get("s1")).toMatchObject({ state: "final", lotCount: 2, soldCount: 1 });
  });

  it("gives an ATG sale no money totals, whatever LAX holds for its lots", async () => {
    const { svc } = service(
      { s1: [row("a", { status: "draft", hasWinner: false, currentPrice: "4500.00" })] },
      { a: "sold" },
    );
    const summaries = await svc.summarise([
      sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }),
    ]);
    expect(summaries.get("s1")).toMatchObject({
      state: "final",
      soldCount: 1,
      totalWithPremium: null,
      topLot: null,
    });
  });

  it("counts only the lots with an ATG link: withdrawn and never-sent lots are not in the result", async () => {
    const draft = { status: "draft" as const, hasWinner: false };
    const { svc } = service(
      {
        s1: [
          row("sold", draft),
          row("unsold", draft),
          row("withdrawn", { status: "cancelled", hasWinner: false }),
          row("never-sent", draft),
        ],
      },
      { sold: "sold", unsold: "not_sold" },
    );
    const summaries = await svc.summarise([
      sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }),
    ]);
    expect(summaries.get("s1")).toMatchObject({ state: "final", lotCount: 2, soldCount: 1 });
  });

  it("leaves a LAX sale's lots alone, linked or not", async () => {
    const { svc } = service({ s1: [row("a"), row("b", { hasWinner: false })] });
    const summaries = await svc.summarise([sale()]);
    expect(summaries.get("s1")).toMatchObject({ lotCount: 2 });
  });

  it("reads every closed ATG sale's results in one call", async () => {
    const { svc, channel } = service({ s1: [row("a")], s2: [row("b")] });
    await svc.summarise([
      { ...sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }), id: "s1" },
      { ...sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }), id: "s2" },
    ]);
    expect(channel.getLotResults).toHaveBeenCalledTimes(1);
    expect(channel.getLotResults).toHaveBeenCalledWith(["s1", "s2"]);
  });

  it("is finalising while the ATG results have not landed", async () => {
    const { svc } = service(
      { s1: [row("a", { status: "draft", hasWinner: false })] },
      { a: "open" },
    );
    const summaries = await svc.summarise([
      sale({ status: "draft", sellingPlatform: "atg", atgAuctionState: "ended" }),
    ]);
    expect(summaries.get("s1")).toEqual({ state: "finalising", pendingLotCount: 1 });
  });
});
