import { saleListRowSchema } from "@/lib/data/http/sales.schema";
import {
  formatSaleLotsLabel,
  parseResultsSummary,
  parseSaleListRowApiPayload,
  readSaleLotCount,
} from "@/lib/sale-list-row";
import { describe, expect, it } from "vitest";

describe("readSaleLotCount", () => {
  it("returns a whole, non-negative count", () => {
    expect(readSaleLotCount(265)).toBe(265);
    expect(readSaleLotCount("8")).toBe(8);
    expect(readSaleLotCount(0)).toBe(0);
  });

  it("throws for a missing or invalid count instead of guessing", () => {
    expect(() => readSaleLotCount(undefined)).toThrow();
    expect(() => readSaleLotCount(null)).toThrow();
    expect(() => readSaleLotCount("bad")).toThrow();
    expect(() => readSaleLotCount(-1)).toThrow();
  });
});

describe("formatSaleLotsLabel", () => {
  it("singular and plural", () => {
    expect(formatSaleLotsLabel(1)).toBe("1 lot");
    expect(formatSaleLotsLabel(10)).toBe("10 lots");
  });
});

describe("parseSaleListRowApiPayload", () => {
  it("parses sale, preview lots, and lotCount", () => {
    const row = parseSaleListRowApiPayload({
      sale: {
        id: "s1",
        title: "Test",
        status: "scheduled",
        deliveryMode: "online",
        startTime: "2026-04-09T10:00:00Z",
        endTime: "2026-04-16T18:00:00Z",
        coverImages: [],
        buyerPremiumRate: "0",
        createdAt: "2026-04-09T10:00:00Z",
        updatedAt: "2026-04-09T10:00:00Z",
      },
      lots: [{ id: "l1", lotNumber: 1, title: "Lot", status: "scheduled" }],
      lotCount: 12,
    });
    expect(row.sale.id).toBe("s1");
    expect(row.lots).toHaveLength(1);
    expect(row.lotCount).toBe(12);
  });

  it("throws when lotCount is missing rather than using the preview length", () => {
    expect(() =>
      parseSaleListRowApiPayload({
        sale: {
          id: "s2",
          title: "T",
          status: "scheduled",
          deliveryMode: "online",
          startTime: "2026-04-09T10:00:00Z",
          endTime: "2026-04-16T18:00:00Z",
          coverImages: [],
          buyerPremiumRate: "0",
          createdAt: "2026-04-09T10:00:00Z",
          updatedAt: "2026-04-09T10:00:00Z",
        },
        lots: [{ id: "a", lotNumber: 1, title: "A", status: "scheduled" }],
      }),
    ).toThrow();
  });
});

describe("saleListRowSchema", () => {
  it("returns parsed sale rows with Date timing fields", () => {
    const row = saleListRowSchema.parse({
      sale: {
        id: "s1",
        title: "Test",
        status: "scheduled",
        deliveryMode: "online",
        startTime: "2026-04-09T10:00:00Z",
        endTime: "2026-04-16T18:00:00Z",
        coverImages: [],
        buyerPremiumRate: "0",
        createdAt: "2026-04-09T10:00:00Z",
        updatedAt: "2026-04-09T10:00:00Z",
      },
      lots: [],
      lotCount: 3,
    });
    expect(row.sale.startTime).toBeInstanceOf(Date);
    expect(row.sale.endTime).toBeInstanceOf(Date);
    expect(row.lotCount).toBe(3);
  });
});

describe("parseResultsSummary for a sale run on ATG", () => {
  it("keeps a missing total null, never £0", () => {
    const summary = parseResultsSummary({
      state: "final",
      lotCount: 6,
      soldCount: 3,
      currency: "GBP",
      totalWithPremium: null,
      topLot: null,
      endedAt: "2026-11-25T08:43:39.256Z",
    });
    expect(summary).toMatchObject({ state: "final", totalWithPremium: null, topLot: null });
  });
});

describe("parseResultsSummary", () => {
  it("reads a finalising sale", () => {
    expect(parseResultsSummary({ state: "finalising", pendingLotCount: 3 })).toEqual({
      state: "finalising",
      pendingLotCount: 3,
    });
  });

  it("reads a final sale with its figures and top lot", () => {
    expect(
      parseResultsSummary({
        state: "final",
        lotCount: 24,
        soldCount: 18,
        currency: "GBP",
        totalWithPremium: "186400.00",
        topLot: { lotId: "l1", priceWithPremium: "42000.00" },
        endedAt: "2026-10-15T20:00:00.000Z",
      }),
    ).toMatchObject({ state: "final", lotCount: 24, soldCount: 18, topLot: { lotId: "l1" } });
  });

  it("reads the top lots, keeping an ATG lot's missing price null", () => {
    const summary = parseResultsSummary({
      state: "final",
      lotCount: 3,
      soldCount: 2,
      currency: "GBP",
      totalWithPremium: null,
      topLot: null,
      soldAtLaxAuctions: true,
      topLots: [
        { lotId: "a", lotNumber: 1, title: "Estuary", images: ["https://cdn.test/a"], price: null },
        {
          lotId: "b",
          lotNumber: 2,
          title: "Harbour",
          images: [],
          price: { amountMinor: 125000, currency: "GBP" },
        },
        { title: "no id" },
      ],
      endedAt: "2026-10-15T20:00:00.000Z",
    });
    expect(summary).toMatchObject({
      soldAtLaxAuctions: true,
      topLots: [
        { lotId: "a", lotNumber: 1, images: ["https://cdn.test/a"], price: null },
        { lotId: "b", price: { amountMinor: 125000, currency: "GBP" } },
      ],
    });
    expect(summary?.state === "final" && summary.topLots).toHaveLength(2);
  });

  it("treats a final summary with no close time or currency as no summary", () => {
    const base = {
      state: "final",
      lotCount: 1,
      soldCount: 1,
      totalWithPremium: "100.00",
      topLot: null,
    };
    expect(parseResultsSummary({ ...base, currency: "GBP" })).toBeNull();
    expect(parseResultsSummary({ ...base, endedAt: "2026-10-15T20:00:00.000Z" })).toBeNull();
  });

  it("drops a top lot with an empty lot id", () => {
    const summary = parseResultsSummary({
      state: "final",
      lotCount: 1,
      soldCount: 1,
      currency: "GBP",
      totalWithPremium: "100.00",
      topLot: { lotId: "", priceWithPremium: "100.00" },
      endedAt: "2026-10-15T20:00:00.000Z",
    });
    expect(summary).toMatchObject({ state: "final", topLot: null });
  });

  it("reads an older payload with no top lots as an empty list", () => {
    const summary = parseResultsSummary({
      state: "final",
      lotCount: 1,
      soldCount: 1,
      currency: "GBP",
      totalWithPremium: "100.00",
      topLot: null,
      endedAt: "2026-10-15T20:00:00.000Z",
    });
    expect(summary).toMatchObject({ topLots: [], soldAtLaxAuctions: false });
  });

  it("treats null and unknown shapes as no summary", () => {
    expect(parseResultsSummary(null)).toBeNull();
    expect(parseResultsSummary(undefined)).toBeNull();
    expect(parseResultsSummary({ state: "something-else" })).toBeNull();
  });
});

describe("public sale rows of ATG-run sales", () => {
  const row = (extra: Record<string, unknown>) => ({
    sale: {
      id: "s1",
      title: "Sale",
      status: "draft",
      deliveryMode: "hybrid",
      startTime: "2026-11-29T18:00:00.000Z",
      endTime: "2026-12-13T19:00:00.000Z",
      ...extra,
    },
    lots: [],
    lotCount: 0,
  });

  it("reads a hybrid or onsite ATG-run sale as online, and a LAX sale as it is", () => {
    expect(parseSaleListRowApiPayload(row({ sellingPlatform: "atg" })).sale.deliveryMode).toBe(
      "online",
    );
    expect(
      parseSaleListRowApiPayload(row({ sellingPlatform: "atg", deliveryMode: "onsite" })).sale
        .deliveryMode,
    ).toBe("online");
    expect(parseSaleListRowApiPayload(row({ sellingPlatform: "lax" })).sale.deliveryMode).toBe(
      "hybrid",
    );
  });
});

describe("parseSaleListRowApiPayload: ATG preview lots", () => {
  const atgSale = {
    id: "s1",
    title: "Signs of the Times",
    status: "scheduled",
    deliveryMode: "online",
    startTime: "2026-04-09T10:00:00Z",
    endTime: "2026-04-16T18:00:00Z",
    coverImages: [],
    buyerPremiumRate: "0",
    createdAt: "2026-04-09T10:00:00Z",
    updatedAt: "2026-04-09T10:00:00Z",
  };

  const lot = (over: Record<string, unknown>) => ({
    id: "l1",
    lotNumber: 1,
    title: "Lot",
    status: "draft",
    images: ["/l1.jpg"],
    ...over,
  });

  it("reads draft lots of a live ATG sale by display status", () => {
    const row = parseSaleListRowApiPayload({
      sale: atgSale,
      lots: [lot({ atgSaleState: "live" })],
      lotCount: 1,
    });
    expect(row.lots[0]?.status).toBe("active");
    expect(row.lots[0]?.images).toEqual(["/l1.jpg"]);
  });

  it("reads draft lots of an ended ATG sale as ended", () => {
    const row = parseSaleListRowApiPayload({
      sale: atgSale,
      lots: [lot({ atgSaleState: "ended", atgSold: true })],
      lotCount: 1,
    });
    expect(row.lots[0]?.status).toBe("ended");
  });

  it("leaves untagged draft lots as draft", () => {
    const row = parseSaleListRowApiPayload({ sale: atgSale, lots: [lot({})], lotCount: 1 });
    expect(row.lots[0]?.status).toBe("draft");
  });
});
