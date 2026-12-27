import { describe, expect, it } from "vitest";
import { mapAdminUserListQuery } from "./admin-user-list-query.js";

describe("mapAdminUserListQuery", () => {
  it("maps tri-state and date ranges", () => {
    const filter = mapAdminUserListQuery({
      limit: 25,
      offset: 0,
      sort: "created_desc",
      emailVerified: "1",
      createdFrom: "2026-01-01",
      createdTo: "2026-01-31",
      kycStatuses: ["approved", "pending"],
    });

    expect(filter.emailVerified).toBe(true);
    expect(filter.kycStatuses).toEqual(["approved", "pending"]);
    expect(filter.createdFrom?.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(filter.createdToExclusive?.toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("prefers status over legacy suspended flag", () => {
    const filter = mapAdminUserListQuery({
      limit: 10,
      offset: 0,
      sort: "name_asc",
      status: "suspended",
    });
    expect(filter.accountStatus).toBe("suspended");
    expect(filter.suspendedOnly).toBeUndefined();
  });

  it("maps the LAX Auctions filter and the first sign-in range to instants", () => {
    const filter = mapAdminUserListQuery({
      limit: 25,
      offset: 0,
      sort: "lax_first_desc",
      laxAuctions: "existing",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
    });

    expect(filter.laxAuctions).toBe("existing");
    expect(filter.sort).toBe("lax_first_desc");
    expect(filter.laxFirstFrom?.toISOString()).toBe("2027-02-22T00:00:00.000Z");
    expect(filter.laxFirstToExclusive?.toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });

  it("leaves the LAX Auctions filters out when none is asked for", () => {
    const filter = mapAdminUserListQuery({ limit: 25, offset: 0, sort: "created_desc" });
    expect(filter).not.toHaveProperty("laxAuctions");
    expect(filter).not.toHaveProperty("laxFirstFrom");
    expect(filter).not.toHaveProperty("laxFirstToExclusive");
  });

  it("reads a date range as London days: BST starts an hour before UTC midnight", () => {
    const filter = mapAdminUserListQuery({
      limit: 25,
      offset: 0,
      sort: "created_desc",
      createdFrom: "2027-07-12",
      createdTo: "2027-07-12",
      laxFirstFrom: "2027-07-01",
      laxFirstTo: "2027-07-31",
    });
    expect(filter.createdFrom?.toISOString()).toBe("2027-07-11T23:00:00.000Z");
    expect(filter.createdToExclusive?.toISOString()).toBe("2027-07-12T23:00:00.000Z");
    expect(filter.laxFirstFrom?.toISOString()).toBe("2027-06-30T23:00:00.000Z");
    expect(filter.laxFirstToExclusive?.toISOString()).toBe("2027-07-31T23:00:00.000Z");
  });

  it("reads the clock-change days as 23 and 25 hours long", () => {
    const base = { limit: 25, offset: 0, sort: "created_desc" } as const;
    const march = mapAdminUserListQuery({
      ...base,
      createdFrom: "2027-03-28",
      createdTo: "2027-03-28",
    });
    expect(march.createdFrom?.toISOString()).toBe("2027-03-28T00:00:00.000Z");
    expect(march.createdToExclusive?.toISOString()).toBe("2027-03-28T23:00:00.000Z");
    const october = mapAdminUserListQuery({
      ...base,
      createdFrom: "2027-10-31",
      createdTo: "2027-10-31",
    });
    expect(october.createdFrom?.toISOString()).toBe("2027-10-30T23:00:00.000Z");
    expect(october.createdToExclusive?.toISOString()).toBe("2027-11-01T00:00:00.000Z");
  });
});
