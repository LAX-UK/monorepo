import type { IAdminHomeMetricsReader } from "@auction/persistence/interfaces";
import { planHomeMetrics } from "@auction/validators";
import type { HomeMetricsDto } from "@auction/validators";
import { describe, expect, it, vi } from "vitest";
import {
  AdminHomeMetricsService,
  HOME_METRICS_CACHE_SECONDS,
  assertMoneyRule,
} from "./admin-home-metrics.service.js";
import { buildPeriodWindows, buildTonightWindow } from "./home-metrics-window.js";

const NOW = new Date("2031-07-15T12:00:00Z");

function emptyReader(): IAdminHomeMetricsReader {
  return {
    flow: vi.fn().mockResolvedValue([]),
    intervals: vi.fn().mockResolvedValue([]),
    closedSales: vi.fn().mockResolvedValue([]),
    closedSalesPerDepartment: vi.fn().mockResolvedValue([]),
    lotResultsBySale: vi.fn().mockResolvedValue([]),
    departmentResults: vi.fn().mockResolvedValue([]),
    departmentResultsForSales: vi.fn().mockResolvedValue([]),
    pipeline: vi.fn().mockResolvedValue({
      invoicedPence: 0,
      paidPence: 0,
      owedPence: 0,
      paidOutPence: 0,
      failedPence: 0,
      laxSalesClosed: 0,
      atgSalesClosed: 0,
    }),
    consignmentFunnel: vi
      .fn()
      .mockResolvedValue({ received: 0, reviewed: 0, accepted: 0, converted: 0 }),
    closingSlots: vi.fn().mockResolvedValue([]),
    atgSalesClosed: vi.fn().mockResolvedValue(0),
  };
}

function memoryCache() {
  const store = new Map<string, { value: string; ttl: number | undefined }>();
  return {
    store,
    get: vi.fn(async (k: string) => store.get(k)?.value ?? null),
    set: vi.fn(async (k: string, value: string, ttl?: number) => {
      store.set(k, { value, ttl });
    }),
  };
}

describe("AdminHomeMetricsService per role", () => {
  const ROLE_TABLE = [
    [["administrator"], ["hammer_total", "sell_through", "unpaid_over_7_days", "payouts_due"]],
    [["sales_manager"], ["lots_sold", "sell_through", "bidders_approved", "bids_per_lot"]],
    [
      ["saleroom_clerk"],
      ["lots_tonight", "bidders_registered", "telephone_lines", "absentee_bids"],
    ],
    [["specialist"], ["consignments_received", "lots_published", "sell_through", "days_to_decide"]],
    [
      ["client_services"],
      ["messages_answered", "reply_time", "onboarding_issues", "registrations_approved"],
    ],
    [["finance"], ["cash_in", "unpaid_over_7_days", "payouts_due", "refunded"]],
    [["fulfilment"], ["to_dispatch", "collections_today", "delivered", "sale_to_delivered"]],
    [
      ["compliance"],
      ["source_of_funds_open", "aml_matches", "data_requests_open", "days_to_clear"],
    ],
    [["read_only"], ["sell_through", "lots_sold", "bidders_approved", "bids_per_lot"]],
  ] as const;

  it.each(ROLE_TABLE)(
    "answers %s with exactly its four figures, in order (counts where there is no finance access)",
    async (roles, ids) => {
      const service = new AdminHomeMetricsService(emptyReader(), null, () => NOW);
      const dto = await service.getMetrics({
        staffRoles: [...roles],
        period: "30d",
        department: "all",
      });
      expect(dto.kpis.map((k) => k.id)).toEqual([...ids]);
    },
  );

  it("marks a figure nothing records yet, with null and the marker, never 0", async () => {
    const service = new AdminHomeMetricsService(emptyReader(), null, () => NOW);
    const dto = await service.getMetrics({
      staffRoles: ["compliance"],
      period: "30d",
      department: "all",
    });
    const requests = dto.kpis.find((k) => k.id === "data_requests_open");
    expect(requests).toMatchObject({ value: null, notYetAvailable: true });
    expect(requests?.comparison.value).toBeNull();
    expect(dto.kpis.find((k) => k.id === "aml_matches")?.notYetAvailable).toBeUndefined();
  });

  it("ends the comparison window at the same time of day as the current partial period", async () => {
    const reader = emptyReader();
    const service = new AdminHomeMetricsService(reader, null, () => NOW);
    await service.getMetrics({ staffRoles: ["administrator"], period: "30d", department: "all" });
    const { previous } = buildPeriodWindows(30, NOW);
    const ends = vi
      .mocked(reader.flow)
      .mock.calls.map(([q]) => q)
      .filter(
        (q) => q.kind === "lots_sold" && q.range.start.getTime() === previous.range.start.getTime(),
      )
      .map((q) => q.range.end.toISOString());
    // 30 calendar days before 13:00 BST on 15 July, not midnight at the end of that day.
    expect(ends).toContain("2031-06-15T12:00:00.000Z");
  });
});

describe("AdminHomeMetricsService cache", () => {
  it("keeps an answer for five minutes per set of roles, period and department", async () => {
    const reader = emptyReader();
    const cache = memoryCache();
    const service = new AdminHomeMetricsService(reader, cache, () => NOW);

    const first = await service.getMetrics({
      staffRoles: ["fulfilment"],
      period: "30d",
      department: "all",
    });
    const calls =
      vi.mocked(reader.flow).mock.calls.length + vi.mocked(reader.intervals).mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    expect(cache.set).toHaveBeenCalledOnce();
    expect([...cache.store.values()][0]?.ttl).toBe(300);
    expect(HOME_METRICS_CACHE_SECONDS).toBe(300);

    const second = await service.getMetrics({
      staffRoles: ["fulfilment"],
      period: "30d",
      department: "all",
    });
    expect(second).toEqual(first);
    expect(
      vi.mocked(reader.flow).mock.calls.length + vi.mocked(reader.intervals).mock.calls.length,
    ).toBe(calls);

    // A different period, department or set of roles is a different answer.
    await service.getMetrics({ staffRoles: ["fulfilment"], period: "7d", department: "all" });
    await service.getMetrics({
      staffRoles: ["fulfilment"],
      period: "30d",
      department: "paintings",
    });
    await service.getMetrics({
      staffRoles: ["fulfilment", "compliance"],
      period: "30d",
      department: "all",
    });
    expect(cache.store.size).toBe(4);
    expect([...cache.store.keys()].every((k) => k.startsWith("admin:home-metrics:v1:"))).toBe(true);
  });

  it("does not share an answer between role sets, so money never crosses to someone without it", async () => {
    const cache = memoryCache();
    const service = new AdminHomeMetricsService(emptyReader(), cache, () => NOW);
    await service.getMetrics({ staffRoles: ["administrator"], period: "30d", department: "all" });
    const readOnly = await service.getMetrics({
      staffRoles: ["read_only"],
      period: "30d",
      department: "all",
    });
    expect(JSON.stringify(readOnly)).not.toMatch(/pence/i);
    expect(cache.store.size).toBe(2);
  });

  it("answers from the database when the cache is down", async () => {
    const cache = {
      get: vi.fn().mockRejectedValue(new Error("redis down")),
      set: vi.fn().mockRejectedValue(new Error("redis down")),
    };
    const service = new AdminHomeMetricsService(emptyReader(), cache, () => NOW);
    const dto = await service.getMetrics({
      staffRoles: ["compliance"],
      period: "7d",
      department: "all",
    });
    expect(dto.kpis).toHaveLength(4);
  });

  it("reads nothing for money when the caller has no finance.read", async () => {
    const reader = emptyReader();
    const service = new AdminHomeMetricsService(reader, null, () => NOW);
    await service.getMetrics({ staffRoles: ["read_only"], period: "30d", department: "all" });
    const kinds = vi.mocked(reader.flow).mock.calls.map(([q]) => q.kind);
    expect(kinds).not.toContain("cash_in");
    expect(kinds).not.toContain("cash_out");
    expect(kinds).not.toContain("invoiced");
    expect(reader.pipeline).not.toHaveBeenCalled();
  });

  it("a figure with nothing behind it is null or zero, never made up", async () => {
    const service = new AdminHomeMetricsService(emptyReader(), null, () => NOW);
    const dto = await service.getMetrics({
      staffRoles: ["administrator"],
      period: "sale",
      department: "all",
    });
    expect(dto.sales).toEqual({ latest: null, previous: null });
    const hammer = dto.kpis.find((k) => k.id === "hammer_total");
    expect(hammer?.value).toBeNull();
    expect(hammer?.comparison.value).toBeNull();
    expect(hammer?.series.points).toEqual([]);
    const rate = dto.kpis.find((k) => k.id === "sell_through");
    expect(rate?.value).toBeNull();
  });
});

describe("AdminHomeMetricsService ATG results", () => {
  const ATG_SALE = {
    id: "sale-atg",
    title: "ATG sale",
    department: "paintings",
    endedAt: new Date("2031-07-10T18:00:00Z"),
    platform: "atg" as const,
  };

  it("says a period includes ATG sales only when one closed in it", async () => {
    const reader = emptyReader();
    const service = new AdminHomeMetricsService(reader, null, () => NOW);
    const none = await service.getMetrics({
      staffRoles: ["administrator"],
      period: "30d",
      department: "all",
    });
    expect(none.includesAtg).toBeUndefined();

    vi.mocked(reader.atgSalesClosed).mockResolvedValue(2);
    const some = await new AdminHomeMetricsService(reader, null, () => NOW).getMetrics({
      staffRoles: ["administrator"],
      period: "30d",
      department: "paintings",
    });
    expect(some.includesAtg).toBe(true);
    const call = vi.mocked(reader.atgSalesClosed).mock.calls.at(-1)?.[0];
    expect(call?.department).toBe("paintings");
    // The range covers the period and the one before it, as the comparison does.
    const { current, previous } = buildPeriodWindows(30, NOW);
    expect(call?.range).toEqual({ start: previous.range.start, end: current.range.end });
  });

  it("marks an ATG sale in By sale, and draws no bids per lot for it", async () => {
    const reader = emptyReader();
    vi.mocked(reader.closedSales).mockResolvedValue([ATG_SALE]);
    vi.mocked(reader.closedSalesPerDepartment).mockResolvedValue([ATG_SALE]);
    vi.mocked(reader.lotResultsBySale).mockResolvedValue([
      { saleId: "sale-atg", closedLots: 4, soldLots: 3, hammerPence: 90_000, bids: 0, bidLots: 0 },
    ]);
    const dto = await new AdminHomeMetricsService(reader, null, () => NOW).getMetrics({
      staffRoles: ["administrator"],
      period: "sale",
      department: "all",
    });
    expect(dto.includesAtg).toBe(true);
    expect(dto.sales?.latest?.platform).toBe("atg");
    const hammer = dto.kpis.find((k) => k.id === "hammer_total");
    expect(hammer?.value).toBe(90_000);
    expect(dto.kpis.find((k) => k.id === "sell_through")?.value).toBe(7_500);
    const paintings = dto.charts.sellThroughByDepartment?.rows.find(
      (r) => r.department === "paintings",
    );
    expect(paintings).toMatchObject({ closedLots: 4, soldLots: 3, sellThroughBps: 7_500 });
    // ATG gives no LAX bids: unknown, not 0.
    expect(paintings?.bidsPerLotHundredths).toBeNull();
    expect(dto.charts.sellThroughByDepartment?.houseBidsPerLotHundredths).toBeNull();
    expect(dto.charts.salesColumns?.sales[0]?.sale.platform).toBe("atg");
  });

  it("bids per lot divide by the lots LAX holds bids for, not by ATG lots", async () => {
    const reader = emptyReader();
    vi.mocked(reader.departmentResults).mockResolvedValue([
      { department: "paintings", closedLots: 6, soldLots: 5, bids: 20, bidLots: 2 },
    ]);
    const dto = await new AdminHomeMetricsService(reader, null, () => NOW).getMetrics({
      staffRoles: ["administrator"],
      period: "30d",
      department: "all",
    });
    const paintings = dto.charts.sellThroughByDepartment?.rows.find(
      (r) => r.department === "paintings",
    );
    expect(paintings?.sellThroughBps).toBe(8_333);
    expect(paintings?.bidsPerLotHundredths).toBe(1_000);
  });

  it("flags a money pipeline window that closed only ATG sales", async () => {
    const pipeline = (atg: number, lax: number) => ({
      invoicedPence: 0,
      paidPence: 0,
      owedPence: 0,
      paidOutPence: 0,
      failedPence: 0,
      laxSalesClosed: lax,
      atgSalesClosed: atg,
    });
    const ask = async (atg: number, lax: number) => {
      const reader = emptyReader();
      vi.mocked(reader.pipeline).mockResolvedValue(pipeline(atg, lax));
      const dto = await new AdminHomeMetricsService(reader, null, () => NOW).getMetrics({
        staffRoles: ["administrator"],
        period: "30d",
        department: "all",
      });
      return dto.charts.moneyPipeline?.atgOnly;
    };
    expect(await ask(2, 0)).toBe(true);
    expect(await ask(2, 1)).toBeUndefined();
    expect(await ask(0, 0)).toBeUndefined();
  });
});

describe("assertMoneyRule", () => {
  const dto = (extra: object) => ({ kpis: [], charts: {}, ...extra }) as unknown as HomeMetricsDto;

  it("lets a caller with finance.read have money", () => {
    expect(() =>
      assertMoneyRule(
        dto({ charts: { x: { totalPence: 1 } } }),
        planHomeMetrics(["administrator"]),
      ),
    ).not.toThrow();
  });

  it("stops any amount, however deep, reaching a caller without it", () => {
    const plan = planHomeMetrics(["specialist"]);
    expect(() =>
      assertMoneyRule(dto({ charts: { a: { rows: [{ hammerPence: 1 }] } } }), plan),
    ).toThrow(/Money leaked/);
    expect(() => assertMoneyRule(dto({ kpis: [{ unit: "pence" }] }), plan)).toThrow(/Money leaked/);
    expect(() => assertMoneyRule(dto({ kpis: [{ unit: "count", value: 3 }] }), plan)).not.toThrow();
  });
});

describe("London day windows", () => {
  it("keys days by London date and starts each at London midnight", () => {
    const { current } = buildPeriodWindows(7, NOW);
    expect(current.dayKeys).toEqual([
      "2031-07-09",
      "2031-07-10",
      "2031-07-11",
      "2031-07-12",
      "2031-07-13",
      "2031-07-14",
      "2031-07-15",
    ]);
    // Midnight in London in July is 23:00 UTC the evening before.
    expect(current.range.start.toISOString()).toBe("2031-07-08T23:00:00.000Z");
    expect(current.range.end.toISOString()).toBe("2031-07-15T23:00:00.000Z");
  });

  it("starts the day at 00:00 UTC in winter", () => {
    const { current } = buildPeriodWindows(7, new Date("2031-12-10T12:00:00Z"));
    expect(current.range.start.toISOString()).toBe("2031-12-04T00:00:00.000Z");
  });

  it("is a day late in UTC but still today in London just after midnight in summer", () => {
    // 23:30 UTC on the 15th is 00:30 BST on the 16th.
    const { current } = buildPeriodWindows(7, new Date("2031-07-15T23:30:00Z"));
    expect(current.dayKeys.at(-1)).toBe("2031-07-16");
  });

  it("covers the 25-hour day when the clocks go back (26 Oct 2031)", () => {
    const { current } = buildPeriodWindows(7, new Date("2031-10-28T12:00:00Z"));
    expect(current.dayKeys).toEqual([
      "2031-10-22",
      "2031-10-23",
      "2031-10-24",
      "2031-10-25",
      "2031-10-26",
      "2031-10-27",
      "2031-10-28",
    ]);
    expect(current.range.start.toISOString()).toBe("2031-10-21T23:00:00.000Z");
    expect(current.range.end.toISOString()).toBe("2031-10-29T00:00:00.000Z");
  });

  it("covers the 23-hour day when the clocks go forward (30 Mar 2031)", () => {
    const { current } = buildPeriodWindows(7, new Date("2031-04-01T12:00:00Z"));
    expect(current.dayKeys).toContain("2031-03-30");
    expect(current.range.start.toISOString()).toBe("2031-03-26T00:00:00.000Z");
    expect(current.range.end.toISOString()).toBe("2031-04-01T23:00:00.000Z");
  });

  it("is daily for 7 and 30 days and weekly for 90, in 13 buckets counted back from today", () => {
    const week = buildPeriodWindows(90, NOW).current;
    expect(week.grain).toBe("week");
    expect(week.dayKeys).toHaveLength(90);
    expect(week.buckets).toHaveLength(13);
    expect(week.buckets.at(-1)?.sourceKeys).toHaveLength(7);
    expect(week.buckets.at(-1)?.sourceKeys.at(-1)).toBe("2031-07-15");
    expect(week.buckets[0]?.sourceKeys).toHaveLength(6);
    expect(buildPeriodWindows(30, NOW).current.grain).toBe("day");
    expect(buildPeriodWindows(7, NOW).current.buckets).toHaveLength(7);
  });

  it("puts the previous period straight before the current one", () => {
    const { current, previous } = buildPeriodWindows(30, NOW);
    expect(previous.dayKeys).toHaveLength(30);
    expect(previous.range.end.getTime()).toBe(current.range.start.getTime());
  });

  it("compares a scheduled kind's whole day today with the whole of yesterday", () => {
    const t = buildTonightWindow(NOW, "scheduled");
    expect(t.range.start.toISOString()).toBe("2031-07-14T23:00:00.000Z");
    expect(t.range.end.toISOString()).toBe("2031-07-15T23:00:00.000Z");
    expect(t.previous.start.toISOString()).toBe("2031-07-13T23:00:00.000Z");
    expect(t.previous.end.toISOString()).toBe("2031-07-14T23:00:00.000Z");
    expect(t.buckets).toHaveLength(24);
    expect(t.buckets[0]?.key).toBe("2031-07-15T00");
    expect(t.buckets.at(-1)?.key).toBe("2031-07-15T23");
  });

  it("compares a happened kind so far today with yesterday up to the same time", () => {
    const t = buildTonightWindow(NOW, "happened");
    expect(t.range.start.toISOString()).toBe("2031-07-14T23:00:00.000Z");
    expect(t.range.end.toISOString()).toBe(NOW.toISOString());
    expect(t.previous.start.toISOString()).toBe("2031-07-13T23:00:00.000Z");
    expect(t.previous.end.toISOString()).toBe("2031-07-14T12:00:00.000Z");
    expect(t.buckets).toHaveLength(14);
    expect(t.buckets.at(-1)?.key).toBe("2031-07-15T13");
  });

  it("reads 14:00 London as 15 buckets, and holds across the clocks going back", () => {
    // 14:00 BST on 2031-07-15 is 13:00Z.
    const now = new Date("2031-07-15T13:00:00Z");
    expect(buildTonightWindow(now, "happened").buckets).toHaveLength(15);
    expect(buildTonightWindow(now, "scheduled").buckets).toHaveLength(24);
    // 14:00 GMT on Mon 27 Oct 2031 (clocks went back on Sun 26 Oct): yesterday was 25 hours long.
    const after = new Date("2031-10-27T14:00:00Z");
    const t = buildTonightWindow(after, "scheduled");
    expect(t.previous.start.toISOString()).toBe("2031-10-25T23:00:00.000Z");
    expect(t.previous.end.toISOString()).toBe("2031-10-27T00:00:00.000Z");
    expect(t.range.start.toISOString()).toBe("2031-10-27T00:00:00.000Z");
    const h = buildTonightWindow(after, "happened");
    expect(h.previous.end.toISOString()).toBe("2031-10-26T14:00:00.000Z");
    expect(h.buckets).toHaveLength(15);
  });
});
