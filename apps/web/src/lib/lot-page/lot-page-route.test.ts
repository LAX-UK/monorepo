import { describe, expect, it } from "vitest";
import { chooseLotPageLayout, lotHasRoom, saleHasRoomFeed } from "./lot-page-route";

describe("chooseLotPageLayout", () => {
  it("draws the template for a lot in a loaded sale, in-room-only sales included", () => {
    expect(
      chooseLotPageLayout({ atgReadOnlyCatalog: false, saleId: "sale-1", saleLoaded: true }),
    ).toBe("template");
  });

  it("draws the template for a lot with no sale", () => {
    expect(
      chooseLotPageLayout({ atgReadOnlyCatalog: false, saleId: null, saleLoaded: false }),
    ).toBe("template");
  });

  it("says the sale is unavailable when its sale did not load", () => {
    expect(
      chooseLotPageLayout({ atgReadOnlyCatalog: false, saleId: "sale-1", saleLoaded: false }),
    ).toBe("sale_unavailable");
  });

  it("keeps a lot run on ATG on the template whether or not its sale loaded", () => {
    expect(
      chooseLotPageLayout({ atgReadOnlyCatalog: true, saleId: "sale-1", saleLoaded: false }),
    ).toBe("template");
  });
});

describe("lotHasRoom", () => {
  const base = { atgReadOnlyCatalog: false, isHybridSale: false, isOnsiteSale: false };

  it("follows the room for hybrid and in-room-only sales", () => {
    expect(lotHasRoom({ ...base, isHybridSale: true })).toBe(true);
    expect(lotHasRoom({ ...base, isOnsiteSale: true })).toBe(true);
  });

  it("has none for an online sale or a lot run on ATG", () => {
    expect(lotHasRoom(base)).toBe(false);
    expect(lotHasRoom({ ...base, isOnsiteSale: true, atgReadOnlyCatalog: true })).toBe(false);
  });
});

describe("saleHasRoomFeed", () => {
  it("reads the room's state for hybrid and in-room-only sales", () => {
    expect(saleHasRoomFeed("hybrid")).toBe(true);
    expect(saleHasRoomFeed("onsite")).toBe(true);
  });

  it("does not for an online sale or a lot with no sale", () => {
    expect(saleHasRoomFeed("online")).toBe(false);
    expect(saleHasRoomFeed(null)).toBe(false);
    expect(saleHasRoomFeed(undefined)).toBe(false);
  });
});
