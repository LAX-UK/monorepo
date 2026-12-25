import type {
  AdminSaleReadinessSourceRow,
  IAdminSaleReadinessReader,
  SaleLiveProgressRow,
} from "@auction/persistence/interfaces";
import { describe, expect, it, vi } from "vitest";
import {
  AdminSaleReadinessService,
  liveProgressOf,
  saleReadinessForViewer,
} from "./admin-sale-readiness.service.js";

const source = (patch: Partial<AdminSaleReadinessSourceRow>): AdminSaleReadinessSourceRow => ({
  saleId: "sale_1",
  title: "Winter sale",
  status: "draft",
  staffBucket: "draft",
  atgOwned: false,
  deliveryMode: "online",
  startTime: new Date("2030-01-01T10:00:00.000Z"),
  endTime: new Date("2030-01-02T18:00:00.000Z"),
  department: "watches-clocks",
  coverKey: "sales/cover-1.jpg",
  lotsTotal: 265,
  lotsPublished: 0,
  lotsDraft: 265,
  lotsMissingPhotos: 12,
  lotsMissingEstimates: 40,
  lotsEstimateAboveCeiling: 0,
  pendingRegistrations: 0,
  pendingTelephoneBookings: 0,
  sessionStatus: null,
  ...patch,
});

/** A reader over fixed rows that filters and counts by department the way the real one does. */
function readerOf(rows: AdminSaleReadinessSourceRow[]): IAdminSaleReadinessReader {
  return {
    listUpcomingAndLiveSales: async (limit, department) =>
      rows.filter((r) => department === undefined || r.department === department).slice(0, limit),
    countListedSales: async () => {
      const counts = new Map<string | null, number>();
      for (const r of rows) counts.set(r.department, (counts.get(r.department) ?? 0) + 1);
      return {
        departments: [...counts].map(([department, count]) => ({ department, count })),
        live: rows.filter((r) => r.staffBucket === "live").length,
      };
    },
  };
}

function service(rows: AdminSaleReadinessSourceRow[]) {
  const reader = readerOf(rows);
  return new AdminSaleReadinessService(reader);
}

describe("AdminSaleReadinessService", () => {
  it("names lots whose high estimate is above a tenth of their bid ceiling", async () => {
    const [row] = await service([source({ lotsEstimateAboveCeiling: 2 })]).listReadiness(6);
    const item = row?.blockers.find((blocker) => blocker.id === "estimate-above-ceiling");
    expect(item).toMatchObject({
      label:
        "2 lots have a high estimate above a tenth of their bid ceiling. Raise their ceiling before the sale.",
      count: 2,
      href: "/admin/sales/sale_1/lots",
    });
    expect(row?.lotsEstimateAboveCeiling).toBe(2);
  });

  it("reads one such lot in the singular, and says nothing when there are none", async () => {
    const [one] = await service([source({ lotsEstimateAboveCeiling: 1 })]).listReadiness(6);
    expect(one?.blockers.find((b) => b.id === "estimate-above-ceiling")?.label).toBe(
      "1 lot has a high estimate above a tenth of its bid ceiling. Raise its ceiling before the sale.",
    );
    const [none] = await service([source({})]).listReadiness(6);
    expect(none?.blockers.some((b) => b.id === "estimate-above-ceiling")).toBe(false);
  });

  it("leaves the item off a sale ATG owns, whose lots are set up on ATG", async () => {
    const [row] = await service([
      source({ atgOwned: true, lotsEstimateAboveCeiling: 3 }),
    ]).listReadiness(6);
    expect(row?.blockers.some((b) => b.id === "estimate-above-ceiling")).toBe(false);
  });

  it("lists the lot setup a sale that LAX runs still needs", async () => {
    const [row] = await service([source({})]).listReadiness(6);
    expect(row?.runsOn).toBe("lax");
    expect(row?.blockers.map((b) => b.id)).toEqual([
      "draft-lots",
      "missing-photos",
      "missing-estimates",
    ]);
  });

  it("never reads the lots of a sale ATG owns as draft lots or setup tasks", async () => {
    const [row] = await service([
      source({ atgOwned: true, staffBucket: "live", status: "draft", lotsPublished: 0 }),
    ]).listReadiness(6);
    expect(row).toMatchObject({
      runsOn: "atg",
      lotsDraft: 0,
      lotsMissingPhotos: 0,
      lotsMissingEstimates: 0,
      lotsEstimateAboveCeiling: 0,
      lotsPublished: 265,
      blockers: [],
    });
  });

  it("still lists a registration waiting on a sale ATG owns", async () => {
    const [row] = await service([
      source({ atgOwned: true, staffBucket: "upcoming", pendingRegistrations: 2 }),
    ]).listReadiness(6);
    expect(row?.blockers.map((b) => b.id)).toEqual(["pending-registrations"]);
  });

  it("opens the saleroom console only for a live sale with a room", async () => {
    const [live] = await service([
      source({ staffBucket: "live", status: "active", deliveryMode: "onsite" }),
    ]).listReadiness(6);
    expect(live?.consoleHref).not.toBeNull();
    const [atg] = await service([
      source({ atgOwned: true, staffBucket: "live", deliveryMode: "onsite" }),
    ]).listReadiness(6);
    expect(atg?.consoleHref).toBeNull();
  });
});

const progress = (patch: Partial<SaleLiveProgressRow> = {}): SaleLiveProgressRow => ({
  saleId: "sale_1",
  lotsTotal: 180,
  lotsClosed: 16,
  lotsSold: 16,
  hammerPence: 21_300_000,
  nextLotClosesAt: new Date("2030-01-01T18:05:00.000Z"),
  nextLotNumber: 17,
  bids: 1412,
  bidders: 324,
  ...patch,
});

describe("sale readiness: department, cover, closing time and live progress", () => {
  const withExtras = (rows: AdminSaleReadinessSourceRow[], p?: SaleLiveProgressRow) => {
    const readProgress = vi.fn(async (ids: readonly string[]) =>
      p && ids.includes(p.saleId)
        ? new Map([[p.saleId, p]])
        : new Map<string, SaleLiveProgressRow>(),
    );
    const resolveMany = vi.fn(async (keys: readonly string[]) =>
      keys.map((key) => `https://cdn.example.test/${key}`),
    );
    const reader = readerOf(rows);
    return {
      service: new AdminSaleReadinessService(reader, {
        liveProgress: { readProgress },
        media: { resolveMany },
      }),
      readProgress,
      resolveMany,
    };
  };

  it("adds the department, the closing time and a cover URL, never the storage key", async () => {
    const { service } = withExtras([source({})]);
    const [row] = await service.listReadiness(6);
    expect(row).toMatchObject({
      department: "watches-clocks",
      closesAt: "2030-01-02T18:00:00.000Z",
      coverUrl: "https://cdn.example.test/sales/cover-1.jpg",
      live: null,
    });
    expect(JSON.stringify(row)).not.toContain('"sales/cover-1.jpg"');
  });

  it("leaves the cover null when the sale has none", async () => {
    const { service } = withExtras([source({ coverKey: null, department: null })]);
    const [row] = await service.listReadiness(6);
    expect(row).toMatchObject({ coverUrl: null, department: null });
  });

  it("reads live progress for the live sales in one call, and none for the rest", async () => {
    const live = source({ saleId: "sale_1", staffBucket: "live", status: "active" });
    const next = source({ saleId: "sale_2", staffBucket: "upcoming", status: "scheduled" });
    const { service, readProgress } = withExtras([live, next], progress());
    const [a, b] = await service.listReadiness(6);
    expect(readProgress).toHaveBeenCalledTimes(1);
    expect(readProgress).toHaveBeenCalledWith(["sale_1"]);
    expect(a?.live).toEqual({
      firstLotClosesAt: null,
      lot: { number: 17, of: 180 },
      sold: 16,
      bids: 1412,
      bidders: 324,
      hammerPence: 21_300_000,
    });
    expect(b?.live).toBeNull();
  });

  it("shows the first closing time, and no lot or hammer, before any lot has closed", () => {
    expect(
      liveProgressOf(
        progress({ lotsClosed: 0, lotsSold: 0, hammerPence: 0, bids: 1240, bidders: 318 }),
      ),
    ).toEqual({
      firstLotClosesAt: "2030-01-01T18:05:00.000Z",
      lot: null,
      sold: null,
      bids: 1240,
      bidders: 318,
    });
  });

  it("leaves hammer out until a lot has sold", () => {
    const live = liveProgressOf(progress({ lotsClosed: 3, lotsSold: 0, hammerPence: 0 }));
    expect(live.sold).toBe(0);
    expect(live).not.toHaveProperty("hammerPence");
  });

  it("reads a live sale with no lot figures yet as zero bids, not a failure", () => {
    expect(liveProgressOf(undefined)).toEqual({
      firstLotClosesAt: null,
      lot: null,
      sold: null,
      bids: 0,
      bidders: 0,
    });
  });

  it("gives hammer so far only to people with finance.read", async () => {
    const live = source({ staffBucket: "live", status: "active" });
    const { service } = withExtras([live], progress());
    const rows = await service.listReadiness(6);
    const clerk = saleReadinessForViewer(rows, "staff", ["saleroom_clerk"]);
    expect(clerk[0]?.live).not.toHaveProperty("hammerPence");
    expect(clerk[0]?.live?.sold).toBe(16);
    const finance = saleReadinessForViewer(rows, "staff", ["finance"]);
    expect(finance[0]?.live?.hammerPence).toBe(21_300_000);
    const admin = saleReadinessForViewer(rows, "staff", ["administrator"]);
    expect(admin[0]?.live?.hammerPence).toBe(21_300_000);
  });
});

describe("AdminSaleReadinessService.listHomeSales", () => {
  const rows = [
    source({ saleId: "a", department: "watches-clocks" }),
    source({ saleId: "b", department: "paintings" }),
    source({ saleId: "c", department: "watches-clocks" }),
    source({ saleId: "d", department: null }),
    source({ saleId: "e", department: "watches-clocks" }),
  ];

  it("filters on the server and still counts every department's sales", async () => {
    const result = await service(rows).listHomeSales(2, "watches-clocks");
    expect(result.items.map((r) => r.saleId)).toEqual(["a", "c"]);
    expect(result.total).toBe(5);
    expect(result.live).toBe(0);
    expect(result.departments).toEqual([
      { slug: "paintings", count: 1 },
      { slug: "watches-clocks", count: 3 },
    ]);
  });

  it("counts the live sales whatever the department chosen", async () => {
    const withLive = [
      source({ saleId: "a", department: "paintings", staffBucket: "live", status: "active" }),
      source({ saleId: "b", department: "watches-clocks" }),
      source({ saleId: "c", department: null, staffBucket: "live", status: "active" }),
    ];
    const result = await service(withLive).listHomeSales(5, "watches-clocks");
    expect(result.items.map((r) => r.saleId)).toEqual(["b"]);
    expect(result.live).toBe(2);
    expect(result.total).toBe(3);
  });

  it("returns every department's sales, up to the limit, under all", async () => {
    const result = await service(rows).listHomeSales(3, "all");
    expect(result.items.map((r) => r.saleId)).toEqual(["a", "b", "c"]);
    expect(result.total).toBe(5);
  });
});

describe("AdminSaleReadinessService.countLiveSales", () => {
  it("counts the live sales from the counting read alone", async () => {
    const rows = [
      source({ saleId: "a", staffBucket: "live", status: "active" }),
      source({ saleId: "b" }),
    ];
    const listUpcomingAndLiveSales = vi.fn();
    const reader = { ...readerOf(rows), listUpcomingAndLiveSales };
    expect(await new AdminSaleReadinessService(reader).countLiveSales()).toBe(1);
    expect(listUpcomingAndLiveSales).not.toHaveBeenCalled();
  });
});

describe("sale readiness: covers in one batch", () => {
  const reader = (rows: AdminSaleReadinessSourceRow[]): IAdminSaleReadinessReader => ({
    ...readerOf(rows),
  });

  it("resolves every cover in one call, leaving sales with no cover without one", async () => {
    const resolveMany = vi.fn(async (keys: readonly string[]) =>
      keys.map((key) => `https://cdn.example.test/${key}`),
    );
    const service = new AdminSaleReadinessService(
      reader([
        source({ saleId: "a", coverKey: "a.jpg" }),
        source({ saleId: "b", coverKey: null }),
        source({ saleId: "c", coverKey: "c.jpg" }),
      ]),
      { liveProgress: { readProgress: async () => new Map() }, media: { resolveMany } },
    );
    const rows = await service.listReadiness(6);
    expect(resolveMany).toHaveBeenCalledTimes(1);
    expect(resolveMany).toHaveBeenCalledWith(["a.jpg", "c.jpg"]);
    expect(rows.map((r) => r.coverUrl)).toEqual([
      "https://cdn.example.test/a.jpg",
      null,
      "https://cdn.example.test/c.jpg",
    ]);
  });

  it("never lets a storage key through when the resolver could not sign it", async () => {
    const service = new AdminSaleReadinessService(reader([source({ coverKey: "sales/x.jpg" })]), {
      liveProgress: { readProgress: async () => new Map() },
      media: { resolveMany: async (keys) => [...keys] },
    });
    expect((await service.listReadiness(6))[0]?.coverUrl).toBeNull();
  });

  it("does not call the resolver when no sale has a cover", async () => {
    const resolveMany = vi.fn(async (keys: readonly string[]) => [...keys]);
    const service = new AdminSaleReadinessService(reader([source({ coverKey: null })]), {
      liveProgress: { readProgress: async () => new Map() },
      media: { resolveMany },
    });
    await service.listReadiness(6);
    expect(resolveMany).not.toHaveBeenCalled();
  });
});

describe("sale readiness: what only running the room needs", () => {
  const row = (): Parameters<typeof saleReadinessForViewer>[0][number] => ({
    saleId: "s1",
    title: "Evening sale",
    status: "active",
    deliveryMode: "hybrid",
    runsOn: "lax",
    startTime: null,
    closesAt: null,
    department: null,
    coverUrl: null,
    live: null,
    daysToStart: 0,
    lotsTotal: 10,
    lotsPublished: 10,
    lotsDraft: 0,
    lotsMissingPhotos: 0,
    lotsMissingEstimates: 0,
    lotsEstimateAboveCeiling: 0,
    pendingRegistrations: 0,
    pendingTelephoneBookings: 3,
    sessionStatus: "live",
    blockers: [
      { id: "pending-telephone", label: "3 telephone bookings", count: 3, href: "/admin/saleroom" },
    ],
    href: "/admin/sales/s1",
    consoleHref: "/admin/saleroom/console/s1",
  });

  it("keeps the console, session and telephone lines for the people who run the room", () => {
    const [clerk] = saleReadinessForViewer([row()], "staff", ["saleroom_clerk"]);
    expect(clerk?.consoleHref).toBe("/admin/saleroom/console/s1");
    expect(clerk?.sessionStatus).toBe("live");
    expect(clerk?.pendingTelephoneBookings).toBe(3);
  });

  it("leaves them out for read-only staff, who still see the sale", () => {
    const [readOnly] = saleReadinessForViewer([row()], "staff", ["read_only"]);
    expect(readOnly).toMatchObject({
      title: "Evening sale",
      href: "/admin/sales/s1",
      consoleHref: null,
      sessionStatus: null,
      pendingTelephoneBookings: 0,
    });
    expect(readOnly?.blockers.map((b) => b.id)).not.toContain("pending-telephone");
  });
});
