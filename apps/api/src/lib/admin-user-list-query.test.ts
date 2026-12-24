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
});
