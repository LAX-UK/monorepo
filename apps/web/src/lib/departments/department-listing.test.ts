import { describe, expect, it } from "vitest";
import {
  departmentListingHref,
  isFilteredListing,
  parseDepartmentListing,
  withListing,
} from "./department-listing";

const PATH = "/departments/paintings";

describe("department listing", () => {
  it("shows what is on sale, soonest first, with no address parameters", () => {
    const listing = parseDepartmentListing({});
    expect(listing).toEqual({ view: "on-sale", sort: "endingAsc", endingSoon: false, offset: 0 });
    expect(departmentListingHref(PATH, listing)).toBe(PATH);
    expect(isFilteredListing(listing)).toBe(false);
  });

  it("falls back to the defaults for values it does not know", () => {
    const listing = parseDepartmentListing({ status: "x", sort: "x", offset: "-4", ending: "7d" });
    expect(listing).toEqual({ view: "on-sale", sort: "endingAsc", endingSoon: false, offset: 0 });
  });

  it("offers each view only its own sorts", () => {
    expect(parseDepartmentListing({ status: "past", sort: "endingAsc" }).sort).toBe("endedDesc");
    expect(parseDepartmentListing({ status: "past", sort: "hammerDesc" }).sort).toBe("hammerDesc");
  });

  it("applies the ending pill to on sale lots only", () => {
    expect(parseDepartmentListing({ ending: "24h" }).endingSoon).toBe(true);
    expect(parseDepartmentListing({ status: "past", ending: "24h" }).endingSoon).toBe(false);
  });

  it("snaps an offset to the start of its page", () => {
    expect(parseDepartmentListing({ offset: "30" }).offset).toBe(24);
  });

  it("writes only what differs from the default", () => {
    const listing = withListing(parseDepartmentListing({}), { view: "past" });
    expect(departmentListingHref(PATH, listing)).toBe(`${PATH}?status=past`);
    expect(departmentListingHref(PATH, { ...listing, sort: "hammerDesc", offset: 24 })).toBe(
      `${PATH}?status=past&sort=hammerDesc&offset=24`,
    );
    expect(isFilteredListing(listing)).toBe(true);
  });

  it("resets the page, the sort and the pill when the view changes", () => {
    const start = { view: "on-sale", sort: "createdDesc", endingSoon: true, offset: 48 } as const;
    expect(withListing(start, { view: "past" })).toEqual({
      view: "past",
      sort: "endedDesc",
      endingSoon: false,
      offset: 0,
    });
    expect(withListing(start, { sort: "endingAsc" }).offset).toBe(0);
  });
});
