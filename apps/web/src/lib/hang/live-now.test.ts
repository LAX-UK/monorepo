import { describe, expect, it } from "vitest";
import { hangLot, hangSale } from "./hang-fixtures";
import type { HangSale } from "./home-hang";
import { buildLiveNow } from "./live-now";

const NOW = new Date("2026-11-01T12:00:00.000Z");
const DAY = 86_400_000;

type Opts = { lots?: number; photos?: number; cover?: boolean; inRoomNow?: boolean };

function liveSale(id: string, closesInMs: number, opts: Opts = {}): HangSale {
  const { lots = 8, photos = lots, cover = true, inRoomNow } = opts;
  const sale = hangSale({
    id,
    title: `Sale ${id}`,
    status: "active",
    startTime: new Date(NOW.getTime() - DAY),
    endTime: new Date(NOW.getTime() + closesInMs),
    ...(cover
      ? {
          coverSlotAssets: {
            default: { src: `/c-${id}.jpg`, alt: "", focal: { x: 0.5, y: 0.5 } },
          },
        }
      : {}),
    ...(inRoomNow ? { inRoomNow: true, deliveryMode: "hybrid" } : {}),
  } as never);
  return {
    sale,
    lotCount: lots,
    lots: Array.from({ length: lots }, (_, i) =>
      hangLot({
        id: `${id}-l${i}`,
        saleId: id,
        lotNumber: i + 1,
        title: `Work ${i}`,
        images: i < photos ? [`/${id}-${i}.jpg`] : [],
      }),
    ),
  };
}

const ids = (sales: HangSale[]) =>
  sales
    .map((s) => s.sale)
    .sort((a, b) => a.endTime.getTime() - b.endTime.getTime())
    .map((s) => s.id);
const build = (sales: HangSale[], pool = {}) =>
  buildLiveNow({ liveSaleIds: ids(sales) }, sales, NOW, pool);

describe("buildLiveNow", () => {
  it("is absent with one live sale, so the page keeps its single hang", () => {
    expect(buildLiveNow({ liveSaleIds: ["a"] }, [liveSale("a", DAY)], NOW)).toBeNull();
  });

  it("makes a card per live sale, soonest close first", () => {
    const vm = build([liveSale("b", 2 * DAY), liveSale("a", DAY)]);
    expect(vm?.cards.map((c) => c.id)).toEqual(["a", "b"]);
    expect(vm?.allLive).toBeNull();
  });

  it("caps the row at three cards and links to all live sales with four or more", () => {
    const vm = build([1, 2, 3, 4, 5].map((n) => liveSale(`s${n}`, n * DAY)));
    expect(vm?.cards.map((c) => c.id)).toEqual(["s1", "s2", "s3"]);
    expect(vm?.allLive).toEqual({ href: "/sales?tab=live", label: "All live sales (5)" });
  });

  it("has no link with three live sales or fewer", () => {
    const vm = build([1, 2, 3].map((n) => liveSale(`s${n}`, n * DAY)));
    expect(vm?.cards).toHaveLength(3);
    expect(vm?.allLive).toBeNull();
  });

  it("gives the sale on the cover its card like any other", () => {
    // The cover's lead is not a concept of the row: the soonest-closing sales are the cards.
    const vm = build([liveSale("lead", 3 * DAY), liveSale("a", DAY), liveSale("b", 2 * DAY)]);
    expect(vm?.cards.map((c) => c.id)).toEqual(["a", "b", "lead"]);
  });

  it("words the close by the one rule, and the room while it runs there", () => {
    const vm = build([liveSale("a", 2 * DAY), liveSale("b", 3 * DAY, { inRoomNow: true })]);
    expect(vm?.cards[0]?.close?.text).toBe("Closes in 2 days");
    expect(vm?.cards[1]?.close?.text).toBe("In the room now");
  });

  it("says how the sale is held and how many lots it has", () => {
    const vm = build([liveSale("a", DAY, { lots: 12 }), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.meta).toBe("Online · 12 lots");
  });

  it("draws a strip of linked tiles from three photographed lots, with a +N for the rest", () => {
    const vm = build([liveSale("a", DAY, { lots: 12 }), liveSale("b", 2 * DAY)]);
    const strip = vm?.cards[0]?.strip;
    expect(strip?.lots).toHaveLength(4);
    expect(strip?.moreCount).toBe(8);
    expect(strip?.lots[0]?.href).toMatch(/^\/lot\//);
    expect(strip?.lots[0]?.label).toMatch(/^Lot \d+, Work/);
  });

  it("hides the strip under three photographed lots but keeps the card", () => {
    const vm = build([liveSale("a", DAY, { lots: 10, photos: 2 }), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.id).toBe("a");
    expect(vm?.cards[0]?.strip).toBeNull();
    const three = build([liveSale("a", DAY, { lots: 10, photos: 3 }), liveSale("b", 2 * DAY)]);
    expect(three?.cards[0]?.strip?.lots).toHaveLength(3);
    expect(three?.cards[0]?.strip?.moreCount).toBe(0);
  });

  it("leaves out lots the cover or a rail already placed", () => {
    const vm = build([liveSale("a", DAY, { lots: 4 }), liveSale("b", 2 * DAY)], {
      claimed: new Set(["a-l0", "a-l1"]),
    });
    expect(vm?.cards[0]?.strip).toBeNull();
  });

  it("stands a sale with no cover on the plain surface", () => {
    const vm = build([liveSale("a", DAY, { cover: false }), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.image).toBeNull();
    expect(vm?.cards[1]?.image?.src).toBe("/c-b.jpg");
  });

  it("is absent when fewer than two sales can be drawn", () => {
    expect(buildLiveNow({ liveSaleIds: ["a", "b"] }, [liveSale("a", DAY)], NOW)).toBeNull();
  });
});
