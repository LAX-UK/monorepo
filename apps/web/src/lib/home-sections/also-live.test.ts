import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import type { HangSale } from "@/lib/hang/home-hang";
import type { Sale } from "@auction/types";
import { describe, expect, it } from "vitest";
import { alsoLiveShows, buildAlsoLive } from "./also-live";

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
const scope = (coverSaleIds: string[]) => ({ coverSaleIds, claimed: new Set<string>() });
/** The soonest-closing sale leads the cover, as the home state picks it. */
const build = (sales: HangSale[], cover: string[] = [ids(sales)[0] ?? ""]) =>
  buildAlsoLive({ liveSaleIds: ids(sales) }, sales, NOW, {
    coverSaleIds: cover,
    claimed: new Set(),
  });
const live = (n: number) =>
  Array.from({ length: n }, (_, i) => liveSale(`s${i + 1}`, (i + 1) * DAY));

describe("buildAlsoLive", () => {
  it("is absent with one live sale, so the page keeps its single hang", () => {
    expect(build([liveSale("a", DAY)])).toBeNull();
  });

  it("lists the other sale with two live sales, and leaves the cover sale out", () => {
    const vm = build(live(2));
    expect(vm?.rows.map((r) => r.id)).toEqual(["s2"]);
    expect(vm?.allLive).toBeNull();
  });

  it("lists the other two with three live sales, soonest close first, with no link", () => {
    const vm = build(live(3));
    expect(vm?.rows.map((r) => r.id)).toEqual(["s2", "s3"]);
    expect(vm?.allLive).toBeNull();
  });

  it("caps the rows at two and links to all live sales with four or more", () => {
    const four = build(live(4));
    expect(four?.rows.map((r) => r.id)).toEqual(["s2", "s3"]);
    expect(four?.allLive).toEqual({ href: "/sales?tab=live", label: "All live sales (4)" });
    expect(build(live(6))?.allLive?.label).toBe("All live sales (6)");
  });

  it("leaves out whichever sale the cover leads with, even one that is not the soonest", () => {
    const vm = build(live(3), ["s3"]);
    expect(vm?.rows.map((r) => r.id)).toEqual(["s1", "s2"]);
  });

  it("leaves out every sale on the cover when staff pinned more than one", () => {
    const vm = build(live(4), ["s1", "s2"]);
    expect(vm?.rows.map((r) => r.id)).toEqual(["s3", "s4"]);
    expect(vm?.allLive).toBeNull();
  });

  it("words the close by the one rule, and the room while it runs there", () => {
    const vm = build([
      liveSale("a", DAY),
      liveSale("b", 2 * DAY),
      liveSale("c", 3 * DAY, { sale: { inRoomNow: true, deliveryMode: "hybrid" } }),
    ]);
    expect(vm?.rows[0]?.close?.text).toBe("Closes in 2 days");
    expect(vm?.rows[1]?.close?.text).toBe("In the room now");
  });

  it("says how the sale is held and how many lots it has", () => {
    const vm = build([liveSale("a", DAY), liveSale("b", 2 * DAY, { lots: 12 })]);
    expect(vm?.rows[0]?.meta).toBe("Online · 12 lots");
  });

  it("words how the sale is held as the Coming up cards do", () => {
    const vm = build([
      liveSale("a", DAY),
      liveSale("b", 2 * DAY, { lots: 5, sale: { deliveryMode: "hybrid" } }),
    ]);
    expect(vm?.rows[0]?.meta).toBe("In the room and online · 5 lots");
  });

  it("holds no lots: a row is the sale alone", () => {
    const vm = build(live(2));
    expect(Object.keys(vm?.rows[0] ?? {}).sort()).toEqual(
      ["bidding", "close", "href", "id", "meta", "picture", "pill", "roomLine", "title"].sort(),
    );
  });

  it("words a sale held in the room alone as its lot cards do, never with a clock", () => {
    const start = new Date(NOW.getTime() + 2 * DAY);
    const vm = build([
      liveSale("lead", DAY),
      liveSale("room", 2 * DAY, { sale: { deliveryMode: "onsite", startTime: start } }),
      liveSale("now", 3 * DAY, { sale: { deliveryMode: "onsite", inRoomNow: true } }),
    ]);
    expect(vm?.rows[0]?.close).toBeNull();
    expect(vm?.rows[0]?.roomLine).toMatch(/^In the room · /);
    expect(vm?.rows[1]?.close).toBeNull();
    expect(vm?.rows[1]?.roomLine).toBe("In the room now");
  });

  it("gives a sale that takes web bids a close line and no room line", () => {
    const vm = build(live(2));
    expect(vm?.rows[0]?.close).not.toBeNull();
    expect(vm?.rows[0]?.roomLine).toBeNull();
  });

  it("sends registration to the sale page's register section, never to account creation", () => {
    const vm = build(live(2));
    expect(vm?.rows[0]?.bidding).toEqual({
      kind: "web",
      registerHref: `${vm?.rows[0]?.href}#register-to-bid`,
    });
    expect(vm?.rows[0]?.href).toMatch(/^\/sales\//);
  });

  it("marks a sale held in the room alone, and one run on ATG", () => {
    const vm = build([
      liveSale("lead", DAY),
      liveSale("a", 2 * DAY, { sale: { deliveryMode: "onsite" } }),
      liveSale("b", 3 * DAY, { sale: { sellingPlatform: "atg" } }),
    ]);
    expect(vm?.rows[0]?.bidding).toEqual({ kind: "in-room" });
    expect(vm?.rows[1]?.bidding).toEqual({
      kind: "atg",
      href: expect.any(String),
      label: "Bid on ATG",
    });
  });

  it("gives a sale run on ATG the pill for where it stands, and every other sale none", () => {
    const owned = {
      sellingPlatform: "atg" as const,
      atgDistribution: "public_marketplace" as const,
      status: "draft" as const,
    };
    const atg = { sale: owned };
    // The cover lead is drawn above the rows, so name it: the rows are the other sales.
    const lead = ["lead"];
    const vm = build(
      [liveSale("lead", DAY), liveSale("plain", 2 * DAY), liveSale("a", 3 * DAY, atg)],
      lead,
    );
    expect(vm?.rows.find((r) => r.id === "plain")?.pill).toBeNull();
    expect(vm?.rows.find((r) => r.id === "a")?.pill).toEqual({ label: "Live on ATG", dot: true });

    const closing = build([liveSale("lead", DAY), liveSale("a", -60_000, atg)], lead);
    expect(closing?.rows.find((r) => r.id === "a")?.pill).toEqual({
      label: "Closing now",
      dot: true,
    });

    const closed = build(
      [
        liveSale("lead", DAY),
        liveSale("a", -60_000, { sale: { ...owned, atgBiddingClosed: true } }),
      ],
      lead,
    );
    expect(closed?.rows.find((r) => r.id === "a")?.pill).toEqual({
      label: "Bidding closed",
      dot: false,
    });
  });

  it("draws rows only for sales that loaded, and still links to the live sale it could not draw", () => {
    const sales = live(4);
    const loaded = sales.filter((entry) => entry.sale.id !== "s2");
    const vm = buildAlsoLive({ liveSaleIds: ids(sales) }, loaded, NOW, scope(["s1"]));
    expect(vm?.rows.map((r) => r.id)).toEqual(["s3", "s4"]);
    expect(vm?.allLive?.label).toBe("All live sales (4)");
  });

  it("links to all live sales when only the first few were read", () => {
    const sales = live(3);
    const vm = buildAlsoLive({ liveSaleIds: ["s1", "s2", "s3", "s4"] }, sales, NOW, scope(["s1"]));
    expect(vm?.rows.map((r) => r.id)).toEqual(["s2", "s3"]);
    expect(vm?.allLive?.label).toBe("All live sales (4)");
  });

  it("shows the cover when staff set one", () => {
    const vm = build(live(2));
    expect(vm?.rows[0]?.picture).toEqual({
      kind: "cover",
      src: "/c-s2.jpg",
      focal: { x: 0.5, y: 0.5 },
      aspect: 1.5,
    });
  });

  it("prefers the phone cover, which suits the 4:5 frame, over the default", () => {
    const phone = {
      src: "/phone.jpg",
      width: 800,
      height: 1000,
      focal: { x: 0.4, y: 0.4 },
      zoom: 1,
      alt: "",
      side: "left" as const,
      analysisStatus: "ready" as const,
      colours: null,
      scrim: {},
    };
    const withPhone = liveSale("b", 2 * DAY);
    const slots = withPhone.sale.coverSlotAssets;
    withPhone.sale = {
      ...withPhone.sale,
      coverSlotAssets: { ...slots, phone },
    };
    const vm = build([liveSale("a", DAY), withPhone]);
    expect(vm?.rows[0]?.picture).toEqual({
      kind: "cover",
      src: "/phone.jpg",
      focal: { x: 0.4, y: 0.4 },
      aspect: 0.8,
    });
  });

  it("falls back to the lead lot, then to none", () => {
    const vm = build([liveSale("a", DAY), liveSale("b", 2 * DAY, { cover: false })]);
    expect(vm?.rows[0]?.picture.kind).toBe("lot");
    const bare = build([liveSale("a", DAY), liveSale("b", 2 * DAY, { cover: false, photos: 0 })]);
    expect(bare?.rows[0]?.picture).toEqual({ kind: "none" });
  });

  it("never takes a lead lot the page has already placed", () => {
    const sales = [liveSale("a", DAY), liveSale("b", 2 * DAY, { cover: false })];
    const state = { liveSaleIds: ids(sales) };
    const first = buildAlsoLive(state, sales, NOW, scope(["a"]))?.rows[0]?.picture;
    if (first?.kind !== "lot") throw new Error("expected a lead lot");
    const claimed = new Set([first.lotId]);
    const second = buildAlsoLive(state, sales, NOW, { coverSaleIds: ["a"], claimed })?.rows[0]
      ?.picture;
    expect(second?.kind).toBe("lot");
    expect(second?.kind === "lot" ? second.lotId : first.lotId).not.toBe(first.lotId);
  });

  it("is absent when the other live sale did not load", () => {
    expect(
      buildAlsoLive({ liveSaleIds: ["a", "b"] }, [liveSale("a", DAY)], NOW, scope(["a"])),
    ).toBeNull();
  });
});

describe("every live sale on the cover", () => {
  it("draws no Also live, so the hang is drawn", () => {
    const sales = live(2);
    const state = { liveSaleIds: ["s1", "s2"] };
    expect(buildAlsoLive(state, sales, NOW, scope(["s1", "s2"]))).toBeNull();
    expect(alsoLiveShows(state, sales, ["s1", "s2"])).toBe(false);
  });
});

describe("alsoLiveShows", () => {
  const sales = live(3);

  it("is true when another live sale loaded, so the hidden hang holds no lots back", () => {
    expect(alsoLiveShows({ liveSaleIds: ["s1", "s2"] }, sales, ["s1"])).toBe(true);
  });

  it("is false with one live sale, where the hang is drawn", () => {
    expect(alsoLiveShows({ liveSaleIds: ["s1"] }, sales, ["s1"])).toBe(false);
  });

  it("counts only sales that loaded", () => {
    expect(alsoLiveShows({ liveSaleIds: ["s1", "x"] }, sales, ["s1"])).toBe(false);
  });

  it("agrees with buildAlsoLive", () => {
    for (const liveIds of [
      ["s1"],
      ["s1", "s2"],
      ["s1", "s2", "s3"],
      ["s1", "x"],
      ["s1", "x", "s3"],
    ]) {
      const state = { liveSaleIds: liveIds };
      expect(alsoLiveShows(state, sales, ["s1"])).toBe(
        buildAlsoLive(state, sales, NOW, scope(["s1"])) !== null,
      );
    }
  });
});
