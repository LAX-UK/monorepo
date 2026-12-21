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
  pendingRegistrations: 0,
  pendingTelephoneBookings: 0,
  sessionStatus: null,
  ...patch,
});

function service(rows: AdminSaleReadinessSourceRow[]) {
  const reader: IAdminSaleReadinessReader = { listUpcomingAndLiveSales: async () => rows };
  return new AdminSaleReadinessService(reader);
}

describe("AdminSaleReadinessService", () => {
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
    const resolve = vi.fn(async (key: string | null | undefined) =>
      key ? `https://cdn.example.test/${key}` : null,
    );
    const reader: IAdminSaleReadinessReader = { listUpcomingAndLiveSales: async () => rows };
    return {
      service: new AdminSaleReadinessService(reader, {
        liveProgress: { readProgress },
        media: { resolve },
      }),
      readProgress,
      resolve,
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
