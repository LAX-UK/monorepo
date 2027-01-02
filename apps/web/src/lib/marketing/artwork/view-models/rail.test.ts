import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import { mapSiblingsToRailVM, saleHasRailSiblings } from "./rail";

function lot(id: string, overrides: Partial<Lot> = {}): Lot {
  return {
    id,
    saleId: "sale-1",
    title: `Lot ${id}`,
    lotNumber: 1,
    images: [],
    currentPrice: "100.00",
    endTime: null,
    status: "active",
    sellerId: "seller-1",
    artistId: null,
    bidCount: 0,
    marketingDetails: {},
    ...overrides,
  } as unknown as Lot;
}

const SALE = { id: "sale-1", title: "Autumn sale" };

describe("mapSiblingsToRailVM", () => {
  it("shows the artist the resolver names and never the consignor", () => {
    const current = lot("current", { artistId: "artist-1" });
    const sibling = lot("a", { artistId: "artist-1", sellerId: "seller-9" });
    const other = lot("b", { artistId: "artist-2", sellerId: "seller-9" });

    const rail = mapSiblingsToRailVM(current, SALE, [current, sibling, other], [], (l) =>
      l.artistId === "artist-1" ? "Ada Moore" : null,
    );

    expect(rail.cards.map((card) => card.artistName)).toEqual(["Ada Moore", null]);
    expect(JSON.stringify(rail)).not.toMatch(/Private seller/);
  });

  it("carries the lot's stored preview and colour, and leaves them off when there are none", () => {
    const current = lot("current");
    const withPair = lot("a", {
      imageAssets: [
        { src: "/a.webp", blurDataURL: "data:image/jpeg;base64,AA", dominantHex: "#aabbcc" },
      ],
    });
    const without = lot("b");
    const rail = mapSiblingsToRailVM(current, SALE, [current, withPair, without], [], () => null);
    expect(rail.cards[0]?.preview).toEqual({
      blurDataURL: "data:image/jpeg;base64,AA",
      plate: "#aabbcc",
    });
    expect(rail.cards[1] && "preview" in rail.cards[1]).toBe(false);
  });

  it("falls back to the seller's other lots with a heading that names no person", () => {
    const current = lot("current", { saleId: null });
    const rail = mapSiblingsToRailVM(current, null, null, [lot("a")], () => null);

    expect(rail.heading).toBe("More from this seller");
    expect(rail.cards).toHaveLength(1);
  });

  it("carries no bid state from the cached read (CO-7)", () => {
    const current = lot("current");
    const sibling = lot("a", {
      currentPrice: "4200.00",
      endTime: new Date("2099-01-01T10:00:00.000Z"),
      status: "active",
      resultPending: true,
    });

    const rail = mapSiblingsToRailVM(current, SALE, [current, sibling], [], () => null);

    const [card] = rail.cards;
    expect(card?.saleId).toBe("sale-1");
    for (const key of ["currentPrice", "priceLabel", "endTime", "status", "resultPending"]) {
      expect(card).not.toHaveProperty(key);
    }
    expect(JSON.stringify(rail)).not.toMatch(/4200|2099|Current bid|Starting bid/);
  });

  it("gives a lot run on ATG its line in place of any price, and whole-pound estimates", () => {
    const current = lot("current");
    const atg = lot("a", {
      atgSaleState: "ended",
      atgClosed: true,
      atgSold: true,
      atgHammerPrice: "9200.00",
      marketingDetails: { estimate: { low: "4500", high: "6500", currency: "GBP" } },
    } as Partial<Lot>);
    const plain = lot("b", {
      marketingDetails: { estimate: { low: "4500", high: "6500", currency: "GBP" } },
    } as Partial<Lot>);
    const rail = mapSiblingsToRailVM(current, SALE, [current, atg, plain], [], () => null);
    const [atgCard, plainCard] = rail.cards;
    expect(atgCard?.atgLine).toEqual({ label: "Sold", value: "£9,200 hammer" });
    expect(atgCard?.estimateLine).toBe("£4,500 – £6,500");
    expect(atgCard?.watchClosed).toBe(true);
    expect(plainCard?.watchClosed).toBeUndefined();
    expect(plainCard?.atgLine).toBeUndefined();
    expect(plainCard?.estimateLine).toBe("£4,500.00 – £6,500.00");
  });
});

describe("the seller rail", () => {
  const current = lot("current", { saleId: null });
  const many = (n: number, prefix = "s") =>
    Array.from({ length: n }, (_, i) => lot(`${prefix}${i}`, { saleId: null, sellerId: "" }));

  it("keeps the order the server gave (open lots, then upcoming) and shows eight at most", () => {
    const rail = mapSiblingsToRailVM(current, null, null, many(12), () => null);
    expect(rail.mode).toBe("seller");
    expect(rail.cards.map((card) => card.id)).toEqual(many(8).map((l) => l.id));
  });

  it("leaves out the lot itself", () => {
    const rail = mapSiblingsToRailVM(
      current,
      null,
      null,
      [lot("a"), current, lot("b")],
      () => null,
    );
    expect(rail.cards.map((card) => card.id)).toEqual(["a", "b"]);
  });

  it("prefers the lot's own sale to the seller when the sale has other lots", () => {
    const inSale = lot("current");
    const rail = mapSiblingsToRailVM(
      inSale,
      SALE,
      [inSale, lot("peer")],
      many(3),
      () => null,
      undefined,
      many(3, "e"),
    );
    expect(rail.mode).toBe("sale");
    expect(rail.cards.map((card) => card.id)).toEqual(["peer"]);
  });

  it("names the sale of each card, since the seller's lots are in different sales", () => {
    const rail = mapSiblingsToRailVM(
      current,
      null,
      null,
      [{ ...lot("a"), saleTitle: "Autumn Sale" }, lot("b")],
      () => null,
    );
    expect(rail.cards.map((card) => card.saleTitle)).toEqual(["Autumn Sale", undefined]);
  });

  it("carries no seller identifier on a card, since the server sends none", () => {
    // What the public read returns: no seller on the row, so none on the card.
    const rail = mapSiblingsToRailVM(current, null, null, many(2), () => null);
    for (const card of rail.cards) expect(card.sellerId).toBe("");
    expect(JSON.stringify(rail)).not.toMatch(/seller-\d|acct-/);
    expect(rail.heading).toBe("More from this seller");
  });
});

describe("the ending soon fallback", () => {
  const current = lot("current", { saleId: null });
  const soon = [lot("e1", { saleId: null }), lot("e2", { saleId: null })];

  it("shows the soonest-closing lots when neither the sale nor the seller has another", () => {
    const rail = mapSiblingsToRailVM(current, null, null, [], () => null, undefined, soon);
    expect(rail).toMatchObject({ mode: "ending", heading: "Ending soon", viewAuctionHref: null });
    expect(rail.cards.map((card) => card.id)).toEqual(["e1", "e2"]);
  });

  it("gives way to the seller's lots as soon as there are any", () => {
    const rail = mapSiblingsToRailVM(current, null, null, [lot("a")], () => null, undefined, soon);
    expect(rail.mode).toBe("seller");
    expect(rail.cards.map((card) => card.id)).toEqual(["a"]);
  });

  it("leaves out the lot itself, and shows nothing when nothing else is left", () => {
    const withSelf = mapSiblingsToRailVM(current, null, null, [], () => null, undefined, [
      current,
      ...soon,
    ]);
    expect(withSelf.cards.map((card) => card.id)).toEqual(["e1", "e2"]);
    const alone = mapSiblingsToRailVM(current, null, null, [], () => null, undefined, [current]);
    expect(alone.cards).toEqual([]);
    expect(alone.heading).toBe("");
  });

  it("caps the fallback at eight", () => {
    const lots = Array.from({ length: 12 }, (_, i) => lot(`e${i}`, { saleId: null }));
    const rail = mapSiblingsToRailVM(current, null, null, [], () => null, undefined, lots);
    expect(rail.cards).toHaveLength(8);
  });

  it("is read only when the sale has no other lot to show", () => {
    const inSale = lot("current");
    expect(saleHasRailSiblings(inSale, [inSale])).toBe(false);
    expect(saleHasRailSiblings(inSale, null)).toBe(false);
    expect(saleHasRailSiblings(inSale, [inSale, lot("peer")])).toBe(true);
    expect(saleHasRailSiblings(lot("current", { saleId: null }), [lot("peer")])).toBe(false);
  });
});
