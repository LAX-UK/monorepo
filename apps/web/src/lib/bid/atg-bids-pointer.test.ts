import { buildAtgBidsPointer, hasOpenAtgSale } from "@/lib/bid/atg-bids-pointer";
import { hangSale } from "@/lib/hang/hang-fixtures";
import { saleListRow } from "@/lib/sale-list-row";
import { SALE_PLATFORM_WORDS } from "@auction/domain/sale-words";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";

const NOW = new Date("2026-12-10T12:00:00Z");
const HREF = "https://auctions.lax.bid/";
const HOUR = 3_600_000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

function atgRow(over: Partial<Sale> = {}) {
  return saleListRow(
    hangSale({
      sellingPlatform: "atg",
      status: "draft",
      atgDistribution: "public_marketplace",
      atgAuctionState: "live",
      startTime: at(-24),
      endTime: at(24),
      ...over,
    }),
    [],
  );
}

describe("hasOpenAtgSale", () => {
  it("is true for a live ATG sale", () => {
    expect(hasOpenAtgSale([atgRow()], NOW)).toBe(true);
  });

  it("is true for an upcoming ATG sale", () => {
    expect(hasOpenAtgSale([atgRow({ startTime: at(48), endTime: at(72) })], NOW)).toBe(true);
  });

  it("is true while lots are still open past the end time", () => {
    expect(hasOpenAtgSale([atgRow({ endTime: at(-1) })], NOW)).toBe(true);
  });

  it("is true once ATG has ended every lot but staff have not closed the sale", () => {
    expect(hasOpenAtgSale([atgRow({ atgBiddingClosed: true })], NOW)).toBe(true);
  });

  it("is false once staff have closed the sale", () => {
    expect(hasOpenAtgSale([atgRow({ atgAuctionState: "ended" })], NOW)).toBe(false);
    expect(
      hasOpenAtgSale([atgRow({ atgAuctionState: "ended", atgBiddingClosed: true })], NOW),
    ).toBe(false);
  });

  it("ignores lax bid sales and an empty list", () => {
    const lax = saleListRow(hangSale({ status: "active", startTime: at(-1), endTime: at(1) }), []);
    expect(hasOpenAtgSale([lax], NOW)).toBe(false);
    expect(hasOpenAtgSale([], NOW)).toBe(false);
  });
});

describe("buildAtgBidsPointer", () => {
  it("takes its words and address from the platform registry", () => {
    const pointer = buildAtgBidsPointer([atgRow()], HREF, NOW);
    expect(pointer).toEqual({
      lead: SALE_PLATFORM_WORDS.atg.bidsPointerLead,
      linkText: SALE_PLATFORM_WORDS.atg.host,
      href: HREF,
    });
    expect(`${pointer?.lead}${pointer?.linkText}`).toBe(
      "Bids in sales on ATG are on auctions.lax.bid",
    );
  });

  it("is null with no open ATG sale, or when the sales could not be read", () => {
    expect(buildAtgBidsPointer([atgRow({ atgAuctionState: "ended" })], HREF, NOW)).toBeNull();
    expect(buildAtgBidsPointer(null, HREF, NOW)).toBeNull();
  });
});
