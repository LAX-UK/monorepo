import { describe, expect, it } from "vitest";
import { salesListExportFilters } from "./sales-list-export-filters";

describe("salesListExportFilters", () => {
  it("maps closed lifecycle to the ended state + unsettled settlement", () => {
    expect(
      salesListExportFilters({
        limit: 50,
        offset: 0,
        lifecycle: "closed",
        status: "ended",
      }),
    ).toEqual({
      staffState: "ended",
      settlementStatus: "unsettled",
    });
  });

  it("maps settled lifecycle to the ended state + settled settlement", () => {
    expect(
      salesListExportFilters({
        limit: 50,
        offset: 0,
        lifecycle: "settled",
        status: "ended",
      }),
    ).toEqual({
      staffState: "ended",
      settlementStatus: "settled",
    });
  });

  it("names the upcoming and live tabs by the state staff see, so an ATG sale is in them", () => {
    expect(
      salesListExportFilters(
        { limit: 50, offset: 0, lifecycle: "upcoming", status: "scheduled" },
        "startAsc",
      ),
    ).toEqual({ staffState: "upcoming", sort: "startAsc" });

    expect(
      salesListExportFilters({ limit: 50, offset: 0, lifecycle: "live", status: "active" }),
    ).toEqual({ staffState: "live" });
  });

  it("names the drafts tab by its state, which leaves out the sales ATG owns", () => {
    expect(salesListExportFilters({ limit: 50, offset: 0, status: "draft" })).toEqual({
      staffState: "draft",
    });
  });

  it("carries the needs setup lens", () => {
    expect(
      salesListExportFilters({ limit: 50, offset: 0, status: "draft", needsSetup: true }),
    ).toEqual({ staffState: "draft", needsSetup: "1" });
  });

  it("includes delivery and search", () => {
    expect(
      salesListExportFilters({
        limit: 50,
        offset: 0,
        delivery: "online",
        q: "spring",
      }),
    ).toEqual({ q: "spring", deliveryMode: "online" });
  });
});
