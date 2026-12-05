import type {
  AdminSaleReadinessSourceRow,
  IAdminSaleReadinessReader,
} from "@auction/persistence/interfaces";
import { describe, expect, it } from "vitest";
import { AdminSaleReadinessService } from "./admin-sale-readiness.service.js";

const source = (patch: Partial<AdminSaleReadinessSourceRow>): AdminSaleReadinessSourceRow => ({
  saleId: "sale_1",
  title: "Winter sale",
  status: "draft",
  staffBucket: "draft",
  atgOwned: false,
  deliveryMode: "online",
  startTime: new Date("2030-01-01T10:00:00.000Z"),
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
