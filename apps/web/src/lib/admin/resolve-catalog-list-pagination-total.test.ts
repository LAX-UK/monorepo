import { describe, expect, it } from "vitest";
import {
  resolveLotsListPaginationTotal,
  resolveSalesListPaginationTotal,
} from "./resolve-catalog-list-pagination-total";

describe("resolveLotsListPaginationTotal", () => {
  const lensCounts = {
    all: 120,
    draft: 30,
    upcoming: 12,
    live: 40,
    ended: 36,
    withdrawn: 2,
    ending: 8,
    attention: 5,
  };

  it("returns lens count when only the lens is active", () => {
    expect(
      resolveLotsListPaginationTotal({
        activeLens: "live",
        lensCounts,
        hasFiltersBeyondLens: false,
      }),
    ).toBe(40);
  });

  it("returns undefined when extra filters are active", () => {
    expect(
      resolveLotsListPaginationTotal({
        activeLens: "all",
        lensCounts,
        hasFiltersBeyondLens: true,
      }),
    ).toBeUndefined();
  });
});

describe("resolveLotsListPaginationTotal without a summary", () => {
  it("gives no total, so a failed summary never reads as zero lots", () => {
    expect(
      resolveLotsListPaginationTotal({
        activeLens: "live",
        lensCounts: null,
        hasFiltersBeyondLens: false,
      }),
    ).toBeUndefined();
  });

  it("gives the count of a lifecycle tab", () => {
    const lensCounts = {
      all: 120,
      draft: 30,
      upcoming: 12,
      live: 40,
      ended: 36,
      withdrawn: 2,
      ending: 8,
      attention: 5,
    };
    expect(
      resolveLotsListPaginationTotal({
        activeLens: "ended",
        lensCounts,
        hasFiltersBeyondLens: false,
      }),
    ).toBe(36);
  });
});

describe("resolveSalesListPaginationTotal", () => {
  const lensCounts = {
    all: 50,
    drafts: 3,
    upcoming: 10,
    live: 8,
    ended: 32,
    cancelled: 1,
  };

  it("returns lens count when only the lens is active", () => {
    expect(
      resolveSalesListPaginationTotal({
        activeLensId: "drafts",
        lensCounts,
        hasFiltersBeyondLens: false,
      }),
    ).toBe(3);
  });

  it("returns undefined when search or sheet filters are active", () => {
    expect(
      resolveSalesListPaginationTotal({
        activeLensId: "live",
        lensCounts,
        hasFiltersBeyondLens: true,
      }),
    ).toBeUndefined();
  });
});
