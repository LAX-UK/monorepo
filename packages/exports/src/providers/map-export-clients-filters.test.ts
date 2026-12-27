import { describe, expect, it } from "vitest";
import { mapExportClientsFilters } from "./map-export-clients-filters.js";

const paging = { limit: 10, offset: 0 };

describe("mapExportClientsFilters dates", () => {
  it("reads a date range as London days, the same instants the clients list reads", () => {
    const filter = mapExportClientsFilters(
      {
        createdFrom: "2027-07-12",
        createdTo: "2027-07-12",
        kycVerifiedFrom: "2027-03-28",
        kycVerifiedTo: "2027-03-28",
        laxFirstFrom: "2027-10-31",
        laxFirstTo: "2027-10-31",
      },
      paging,
    );
    expect(filter.createdFrom?.toISOString()).toBe("2027-07-11T23:00:00.000Z");
    expect(filter.createdToExclusive?.toISOString()).toBe("2027-07-12T23:00:00.000Z");
    expect(filter.kycVerifiedFrom?.toISOString()).toBe("2027-03-28T00:00:00.000Z");
    expect(filter.kycVerifiedToExclusive?.toISOString()).toBe("2027-03-28T23:00:00.000Z");
    expect(filter.laxFirstFrom?.toISOString()).toBe("2027-10-30T23:00:00.000Z");
    expect(filter.laxFirstToExclusive?.toISOString()).toBe("2027-11-01T00:00:00.000Z");
  });

  it("matches the summary's week and month starts in GMT", () => {
    const filter = mapExportClientsFilters({ createdFrom: "2027-02-22" }, paging);
    expect(filter.createdFrom?.toISOString()).toBe("2027-02-22T00:00:00.000Z");
  });
});
