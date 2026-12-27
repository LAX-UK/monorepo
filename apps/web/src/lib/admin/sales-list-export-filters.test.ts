import { describe, expect, it } from "vitest";
import { salesListExportFilters } from "./sales-list-export-filters";

const query = (
  patch: Parameters<typeof salesListExportFilters>[0] extends infer Q ? Partial<Q> : never,
) =>
  ({ limit: 50, offset: 0, lens: "all", ...patch }) as Parameters<typeof salesListExportFilters>[0];

describe("salesListExportFilters", () => {
  it("names each tab by the state staff see, so an ATG sale is in the tab it reads", () => {
    expect(salesListExportFilters(query({ lens: "live" }))).toEqual({ staffState: "live" });
    expect(salesListExportFilters(query({ lens: "upcoming" }), "startAsc")).toEqual({
      staffState: "upcoming",
      sort: "startAsc",
    });
    expect(salesListExportFilters(query({ lens: "drafts" }))).toEqual({ staffState: "draft" });
    expect(salesListExportFilters(query({ lens: "cancelled" }))).toEqual({
      staffState: "cancelled",
    });
  });

  it("exports the ended sales with the settlement filter", () => {
    expect(salesListExportFilters(query({ lens: "ended", settlement: "to_settle" }))).toEqual({
      staffState: "ended",
      settlementStatus: "to_settle",
    });
    expect(salesListExportFilters(query({ lens: "ended", settlement: "by_hand" }))).toEqual({
      staffState: "ended",
      settlementStatus: "by_hand",
    });
  });

  it("exports the drafts that need setup", () => {
    expect(salesListExportFilters(query({ lens: "drafts", needsSetup: true }))).toEqual({
      staffState: "draft",
      needsSetup: "1",
    });
  });

  it("exports the departments filtered by, so the file holds the sales the list shows", () => {
    expect(
      salesListExportFilters(query({ lens: "live", departments: ["dept-1", "dept-2"] })),
    ).toEqual({ staffState: "live", departmentIds: "dept-1,dept-2" });
    expect(salesListExportFilters(query({ departments: [] }))).toEqual({});
  });

  it("leaves the state out for All and passes search and delivery on", () => {
    expect(salesListExportFilters(query({ delivery: "online", q: "spring" }))).toEqual({
      deliveryMode: "online",
      q: "spring",
    });
  });
});
