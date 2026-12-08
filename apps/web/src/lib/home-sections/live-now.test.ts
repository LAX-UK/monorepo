import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import type { HangSale } from "@/lib/hang/home-hang";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import { buildLiveNow, liveNowShows } from "./live-now";

const NOW = new Date("2026-11-01T12:00:00.000Z");
const DAY = 86_400_000;

type Opts = {
  lots?: number;
  photos?: number;
  cover?: boolean;
  sale?: Partial<Sale>;
};

function liveSale(id: string, closesInMs: number, opts: Opts = {}): HangSale {
  const { lots = 8, photos = lots, cover = true, sale: overrides = {} } = opts;
  const sale = hangSale({
    id,
    title: `Sale ${id}`,
    status: "active",
    startTime: new Date(NOW.getTime() - DAY),
    endTime: new Date(NOW.getTime() + closesInMs),
    ...(cover
      ? {
          coverSlotAssets: {
            default: {
              src: `/c-${id}.jpg`,
              width: 3000,
              height: 2000,
              focal: { x: 0.5, y: 0.5 },
              zoom: 1,
              alt: "",
              side: "left",
              analysisStatus: "ready",
              colours: null,
              scrim: {},
            },
          },
        }
      : {}),
    ...overrides,
  });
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
    const vm = build([
      liveSale("a", 2 * DAY),
      liveSale("b", 3 * DAY, { sale: { inRoomNow: true, deliveryMode: "hybrid" } }),
    ]);
    expect(vm?.cards[0]?.close?.text).toBe("Closes in 2 days");
    expect(vm?.cards[1]?.close?.text).toBe("In the room now");
  });

  it("says how the sale is held and how many lots it has", () => {
    const vm = build([liveSale("a", DAY, { lots: 12 }), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.meta).toBe("Online · 12 lots");
  });

  it("draws a strip of linked tiles from four photographed lots, with a +N for the rest", () => {
    const vm = build([liveSale("a", DAY, { lots: 12 }), liveSale("b", 2 * DAY)]);
    const strip = vm?.cards[0]?.strip;
    expect(strip?.lots).toHaveLength(4);
    expect(strip?.moreCount).toBe(8);
    expect(strip?.lots[0]?.href).toMatch(/^\/lot\//);
    expect(strip?.lots[0]?.label).toMatch(/^Lot \d+, Work/);
  });

  it("hides the strip under four photographed lots but keeps the card", () => {
    const vm = build([liveSale("a", DAY, { lots: 10, photos: 3 }), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.id).toBe("a");
    expect(vm?.cards[0]?.strip).toBeNull();
    const four = build([liveSale("a", DAY, { lots: 10, photos: 4 }), liveSale("b", 2 * DAY)]);
    expect(four?.cards[0]?.strip?.lots).toHaveLength(4);
    expect(four?.cards[0]?.strip?.moreCount).toBe(6);
  });

  it("leaves out lots the cover or a rail already placed", () => {
    const vm = build([liveSale("a", DAY, { lots: 4 }), liveSale("b", 2 * DAY)], {
      claimed: new Set(["a-l0", "a-l1"]),
    });
    expect(vm?.cards[0]?.strip).toBeNull();
  });

  it("sends registration to the sale page's register section, never to account creation", () => {
    const vm = build([liveSale("a", DAY), liveSale("b", 2 * DAY)]);
    expect(vm?.cards[0]?.bidding).toEqual({
      kind: "web",
      registerHref: `${vm?.cards[0]?.href}#register-to-bid`,
    });
    expect(vm?.cards[0]?.href).toMatch(/^\/sales\//);
  });

  it("marks a sale held in the room alone, and one run on ATG", () => {
    const vm = build([
      liveSale("a", DAY, { sale: { deliveryMode: "onsite" } }),
      liveSale("b", 2 * DAY, { sale: { sellingPlatform: "atg" } }),
    ]);
    expect(vm?.cards[0]?.bidding).toEqual({ kind: "in-room" });
    expect(vm?.cards[1]?.bidding.kind).toBe("atg");
  });

  it("words how the sale is held as the Coming up cards do", () => {
    const vm = build([
      liveSale("a", DAY, { lots: 5, sale: { deliveryMode: "hybrid" } }),
      liveSale("b", 2 * DAY),
    ]);
    expect(vm?.cards[0]?.meta).toBe("Online and in the room · 5 lots");
  });

  it("caps at three of the sales that loaded: one that did not takes no place", () => {
    const sales = [1, 2, 3, 4].map((n) => liveSale(`s${n}`, n * DAY));
    const loaded = sales.filter((entry) => entry.sale.id !== "s1");
    const vm = buildLiveNow({ liveSaleIds: ids(sales) }, loaded, NOW);
    expect(vm?.cards.map((c) => c.id)).toEqual(["s2", "s3", "s4"]);
    expect(vm?.allLive?.label).toBe("All live sales (4)");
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

describe("liveNowShows", () => {
  it("is true when two live sales loaded, so the hidden hang holds no lots back", () => {
    const sales = [liveSale("a", DAY), liveSale("b", 2 * DAY)];
    expect(liveNowShows({ liveSaleIds: ["a", "b"] }, sales)).toBe(true);
  });

  it("is false with one live sale, where the hang is drawn", () => {
    expect(liveNowShows({ liveSaleIds: ["a"] }, [liveSale("a", DAY)])).toBe(false);
  });

  it("counts only sales that loaded", () => {
    expect(liveNowShows({ liveSaleIds: ["a", "b"] }, [liveSale("a", DAY)])).toBe(false);
  });

  it("agrees with buildLiveNow", () => {
    const sales = [liveSale("a", DAY), liveSale("b", 2 * DAY), liveSale("c", 3 * DAY)];
    // "x" never loaded: the three-card cap counts only the sales that did.
    for (const live of [["a"], ["a", "b"], ["a", "b", "c"], ["a", "x"], ["a", "x", "b", "c"]]) {
      const state = { liveSaleIds: live };
      expect(liveNowShows(state, sales)).toBe(buildLiveNow(state, sales, NOW) !== null);
    }
  });
});
