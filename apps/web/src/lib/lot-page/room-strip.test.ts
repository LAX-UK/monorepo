import { describe, expect, it } from "vitest";
import {
  type RoomContext,
  type RoomLot,
  SALE_STREAM_ANCHOR,
  buildRoomStrip,
  lotsAwayOf,
  saleStreamHref,
} from "./room-strip";

function lots(...specs: Array<[string, number, string?]>): RoomLot[] {
  return specs.map(([id, lotNumber, status]) => ({
    id,
    lotNumber,
    title: `Title ${lotNumber}`,
    status: status ?? "active",
    imageUrl: `/img/${id}.jpg`,
  }));
}

const ORDER = lots(["a", 1], ["b", 2], ["c", 3], ["d", 4], ["e", 5]);

const ROOM: RoomContext = {
  lots: ORDER,
  watchHref: "#sale-stream",
  orderOfSaleHref: "/sales/winter",
};

describe("lotsAwayOf", () => {
  it("counts the lots from the block to this one, this one included", () => {
    expect(lotsAwayOf(ORDER, "a", "b")).toBe(1);
    expect(lotsAwayOf(ORDER, "a", "d")).toBe(3);
  });

  it("skips a withdrawn lot between them", () => {
    const order = lots(["a", 1], ["b", 2, "cancelled"], ["c", 3, "voided"], ["d", 4]);
    expect(lotsAwayOf(order, "a", "d")).toBe(1);
  });

  it("skips a lot that already ended out of order between them", () => {
    const order = lots(["a", 1], ["b", 2, "ended"], ["c", 3], ["d", 4]);
    expect(lotsAwayOf(order, "a", "d")).toBe(2);
    expect(lotsAwayOf(order, "a", "b")).toBe(1);
  });

  it("is null for the lot on the block, a lot already past and an unknown lot", () => {
    expect(lotsAwayOf(ORDER, "c", "c")).toBeNull();
    expect(lotsAwayOf(ORDER, "c", "a")).toBeNull();
    expect(lotsAwayOf(ORDER, "c", "zzz")).toBeNull();
    expect(lotsAwayOf(ORDER, "zzz", "c")).toBeNull();
  });

  it("is null between lots, when nothing is on the block", () => {
    expect(lotsAwayOf(ORDER, null, "c")).toBeNull();
  });
});

describe("buildRoomStrip", () => {
  const strip = (over: Partial<Parameters<typeof buildRoomStrip>[0]>) =>
    buildRoomStrip({
      lifecycle: "inRoomLive",
      lotId: "d",
      currentLotId: "a",
      room: ROOM,
      ...over,
    });

  it("says which lot is on the block and how far away this one is", () => {
    expect(strip({})).toMatchObject({
      onBlock: false,
      lotsAway: 3,
      headline: "Lot 1 is on the block now",
      detail: "This lot is 3 lots away",
      orderOfSaleHref: "/sales/winter",
      watchHref: "#sale-stream",
      thumbnail: { src: "/img/a.jpg" },
    });
  });

  it("says 1 lot away in the singular", () => {
    expect(strip({ currentLotId: "c" })?.detail).toBe("This lot is 1 lot away");
  });

  it("is on the block now when this lot is the one", () => {
    expect(strip({ lifecycle: "inRoomOnBlock", currentLotId: "d" })).toMatchObject({
      onBlock: true,
      lotsAway: null,
      headline: "On the block now",
      detail: "The auctioneer is taking bids for this lot",
      thumbnail: { src: "/img/d.jpg" },
    });
  });

  it("is also drawn for a hybrid sale that is live", () => {
    expect(strip({ lifecycle: "liveSaleroom" })).not.toBeNull();
  });

  it("says the sale is live, with no lot on the block, between lots", () => {
    expect(strip({ currentLotId: null })).toMatchObject({
      headline: "The sale is live",
      lotsAway: null,
      thumbnail: null,
    });
  });

  it("names a lot with no number by its title", () => {
    const room = { ...ROOM, lots: [{ id: "x", lotNumber: null, title: "The Barn" }, ...ORDER] };
    expect(strip({ room, currentLotId: "x" })?.headline).toBe("The Barn is on the block now");
  });

  it("is absent before the sale starts and once it is over", () => {
    expect(strip({ lifecycle: "inRoomUpcoming" })).toBeNull();
    expect(strip({ lifecycle: "scheduled" })).toBeNull();
    expect(strip({ lifecycle: "endedSold" })).toBeNull();
    expect(strip({ lifecycle: "endedNoSale" })).toBeNull();
    expect(strip({ lifecycle: "saleroomPaused" })).toBeNull();
  });

  it("offers no watch button when the sale has no stream", () => {
    expect(strip({ room: { ...ROOM, watchHref: null } })?.watchHref).toBeNull();
  });
});

describe("the stream link", () => {
  it("points at the stream panel's id when the page has a stream", () => {
    expect(SALE_STREAM_ANCHOR).toBe("sale-stream");
    expect(saleStreamHref(true)).toBe(`#${SALE_STREAM_ANCHOR}`);
  });

  it("is absent when the page has no stream", () => {
    expect(saleStreamHref(false)).toBeNull();
  });
});
