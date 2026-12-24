import { describe, expect, it } from "vitest";
import {
  countUsersListActiveFilters,
  parseUsersListFilters,
  usersListFiltersToApiParams,
  usersListFiltersToExportFilters,
  usersListFiltersToGetAdminUserListParams,
} from "./users-list-query";

describe("users-list-query", () => {
  it("parses filters from search params", () => {
    const f = parseUsersListFilters({
      emailVerified: "1",
      kycStatus: "approved",
      status: "active",
    });
    expect(f.emailVerified).toBe(true);
    expect(f.kycStatus).toBe("approved");
    expect(f.accountStatus).toBe("active");
    expect(countUsersListActiveFilters(f)).toBeGreaterThan(0);
  });

  it("maps filters to API params", () => {
    const qs = usersListFiltersToApiParams(
      { emailVerified: false, sort: "name_asc" },
      { limit: 25, offset: 0 },
    );
    expect(qs.emailVerified).toBe("0");
    expect(qs.sort).toBe("name_asc");
  });

  describe("LAX Auctions filters", () => {
    const search = {
      laxAuctions: "existing",
      laxFirstFrom: "2027-02-22",
      laxFirstTo: "2027-02-28",
    };

    it("parses the section and the first sign-in range", () => {
      expect(parseUsersListFilters(search)).toEqual({
        laxAuctions: "existing",
        laxFirstFrom: "2027-02-22",
        laxFirstTo: "2027-02-28",
      });
      expect(parseUsersListFilters({ sort: "lax_first_desc" }).sort).toBe("lax_first_desc");
    });

    it("reads every option and drops values the API would refuse", () => {
      for (const value of ["joined", "existing", "signed_in", "none"]) {
        expect(parseUsersListFilters({ laxAuctions: value }).laxAuctions).toBe(value);
      }
      expect(parseUsersListFilters({ laxAuctions: "everyone" })).toEqual({});
      expect(parseUsersListFilters({ laxFirstFrom: "last week", laxFirstTo: "2027-2-8" })).toEqual(
        {},
      );
    });

    it("serialises the same values for the API, the typed read and the export", () => {
      const filters = parseUsersListFilters(search);
      const paging = { limit: 50, offset: 0 };
      expect(usersListFiltersToApiParams(filters, paging)).toMatchObject(search);
      expect(usersListFiltersToGetAdminUserListParams(filters, paging)).toMatchObject(search);
      expect(usersListFiltersToExportFilters(filters)).toEqual(search);
    });

    it("counts the section and the range as one filter each", () => {
      expect(countUsersListActiveFilters({ laxAuctions: "none" })).toBe(1);
      expect(countUsersListActiveFilters({ laxFirstFrom: "2027-02-22" })).toBe(1);
      expect(countUsersListActiveFilters(parseUsersListFilters(search))).toBe(2);
    });

    it("sends nothing LAX Auctions when none is chosen", () => {
      const qs = usersListFiltersToApiParams({}, { limit: 50, offset: 0 });
      expect(Object.keys(qs).filter((key) => key.startsWith("lax"))).toEqual([]);
    });
  });
});
