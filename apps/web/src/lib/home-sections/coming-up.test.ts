import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildComingUp } from "@/lib/home-sections/coming-up";
import { saleListRow } from "@/lib/sale-list-row";
import { describe, expect, it } from "vitest";

const now = new Date("2026-11-01T12:00:00.000Z");
const scheduled = (id: string, over: Parameters<typeof hangSale>[0], lotCount = 6) =>
  saleListRow(hangSale({ id, status: "scheduled", ...over }), [], lotCount);

describe("buildComingUp", () => {
  it("words each sale's start as the one date line, with its title and how it is held", () => {
    const rows = [
      scheduled("near", {
        title: "Winter evening sale",
        startTime: new Date("2026-11-10T18:00:00.000Z"),
        deliveryMode: "onsite",
        locationCity: "London",
      }),
    ];
    expect(buildComingUp(rows, ["near"], now)?.rows[0]).toMatchObject({
      when: "Tue 10 Nov, 18:00 GMT",
      startsAt: "2026-11-10T18:00:00.000Z",
      title: "Winter evening sale",
      meta: "In the room · London · 6 lots",
      consign: null,
    });
  });

  it("names the year only when the sale is not this year", () => {
    const rows = [
      scheduled("dec", { startTime: new Date("2026-12-24T10:00:00.000Z") }),
      scheduled("jan", { startTime: new Date("2027-01-25T10:00:00.000Z") }),
    ];
    const list = buildComingUp(rows, ["dec", "jan"], now);
    expect(list?.rows.map((r) => r.when)).toEqual([
      "Thu 24 Dec, 10:00 GMT",
      "Mon 25 Jan 2027, 10:00 GMT",
    ]);
  });

  it("dates a sale in London time across the clock change", () => {
    const summer = [scheduled("s", { startTime: new Date("2027-06-10T09:00:00.000Z") })];
    expect(buildComingUp(summer, ["s"], now)?.rows[0]?.when).toBe("Thu 10 Jun 2027, 10:00 BST");
  });

  it("offers to consign to a sale that has no lots yet and a deadline ahead", () => {
    const rows = [
      scheduled(
        "s",
        {
          startTime: new Date("2027-03-09T19:00:00.000Z"),
          consignmentDeadline: new Date("2027-01-15T12:00:00.000Z"),
        },
        0,
      ),
    ];
    const row = buildComingUp(rows, ["s"], now)?.rows[0];
    expect(row?.consign).toEqual({ href: "/sell", label: "Consign a work" });
    expect(row?.meta).toBe("Online · consignments close 15 Jan 2027");
  });

  it("shows at most four sales, in the order given, and ignores unknown ids", () => {
    const rows = ["a", "b", "c", "d", "e", "f"].map((id) =>
      scheduled(id, { startTime: new Date("2026-11-10T18:00:00.000Z") }),
    );
    const list = buildComingUp(rows, ["a", "x", "b", "c", "d", "e", "f"], now);
    expect(list?.rows.map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("counts down in the final hour and words the time left within a week", () => {
    const rows = [scheduled("soon", { startTime: new Date("2026-11-01T12:30:00.000Z") })];
    const row = buildComingUp(rows, ["soon"], now)?.rows[0];
    expect(row?.time?.tick?.template).toBe("Opens in {time}");
    const week = [scheduled("w", { startTime: new Date("2026-11-04T12:00:00.000Z") })];
    const near = buildComingUp(week, ["w"], now)?.rows[0];
    expect(near?.time?.text).toBe("Opens in 3 days");
    expect(near?.time?.tick).toBeUndefined();
  });

  it("says Opening now once the start has passed and nothing beyond a week", () => {
    const started = [scheduled("p", { startTime: new Date("2026-11-01T11:00:00.000Z") })];
    expect(buildComingUp(started, ["p"], now)?.rows[0]?.time).toEqual({ text: "Opening now" });
    const far = [scheduled("f", { startTime: new Date("2026-12-01T12:00:00.000Z") })];
    expect(buildComingUp(far, ["f"], now)?.rows[0]?.time).toBeNull();
  });

  it("says nothing of the time left for a sale run on the partner platform", () => {
    const atg = [
      scheduled("atg", {
        startTime: new Date("2026-11-03T12:00:00.000Z"),
        sellingPlatform: "atg",
        atgAuctionState: "live",
      }),
    ];
    const row = buildComingUp(atg, ["atg"], now)?.rows[0];
    expect(row?.time).toBeNull();
    expect(row?.when).toBe("Tue 3 Nov, 12:00 GMT");
  });

  it("gives each row its own sale's date and time line", () => {
    const rows = [
      scheduled("a", { startTime: new Date("2026-11-03T12:00:00.000Z") }),
      scheduled("b", { startTime: new Date("2026-11-04T18:00:00.000Z") }),
      scheduled("c", { startTime: new Date("2027-03-09T19:00:00.000Z") }),
    ];
    const list = buildComingUp(rows, ["a", "b", "c"], now);
    expect(list?.rows.map((r) => [r.id, r.when, r.time?.text ?? null])).toEqual([
      ["a", "Tue 3 Nov, 12:00 GMT", "Opens in 2 days"],
      ["b", "Wed 4 Nov, 18:00 GMT", "Opens in 3 days 6 hours"],
      ["c", "Tue 9 Mar 2027, 19:00 GMT", null],
    ]);
  });

  it("is hidden with no sale to show", () => {
    expect(buildComingUp([], [], now)).toBeNull();
  });
});

describe("buildComingUp pictures", () => {
  const lotsOf = (n: number, withPhoto = true) =>
    Array.from({ length: n }, (_, i) =>
      hangLot({
        id: `x${i}`,
        saleId: "a",
        lotNumber: i + 1,
        status: "scheduled",
        images: withPhoto ? [`/x${i}.jpg`] : [],
      }),
    );
  const row = (id: string, over: Parameters<typeof hangSale>[0] = {}) =>
    scheduled(id, { startTime: new Date("2026-11-10T18:00:00.000Z"), ...over }, 20);

  it("takes the sale's lead lot, from its own lots, when it has no cover", () => {
    const list = buildComingUp([row("a"), row("b")], ["a", "b"], now, {
      lotsBySale: new Map([["a", lotsOf(3)]]),
    });
    expect(list?.rows[0]?.picture).toMatchObject({ kind: "lot", lotId: "x0" });
    expect(list?.rows[1]?.picture).toEqual({ kind: "none" });
  });

  it("prefers the sale's cover, at its focal point", () => {
    const covered = row("a", {
      coverSlotAssets: {
        default: {
          src: "/c.jpg",
          alt: "",
          focal: { x: 0.2, y: 0.8 },
          width: 1600,
          height: 1000,
          zoom: 1,
          side: "left",
          analysisStatus: "ready",
          colours: null,
          scrim: {},
        },
      },
    });
    const list = buildComingUp([covered], ["a"], now, {
      lotsBySale: new Map([["a", lotsOf(3)]]),
    });
    expect(list?.rows[0]?.picture).toEqual({
      kind: "cover",
      src: "/c.jpg",
      focal: { x: 0.2, y: 0.8 },
      aspect: 1.6,
    });
  });

  it("leaves out the lots the page has placed", () => {
    const list = buildComingUp([row("a")], ["a"], now, {
      lotsBySale: new Map([["a", lotsOf(3)]]),
      claimed: new Set(["x0", "x1"]),
    });
    expect(list?.rows[0]?.picture).toMatchObject({ kind: "lot", lotId: "x2" });
  });

  it("is the hatch when no free lot has a photograph, or the lot read is missing", () => {
    const none = { kind: "none" };
    expect(
      buildComingUp([row("a")], ["a"], now, { lotsBySale: new Map([["a", lotsOf(3, false)]]) })
        ?.rows[0]?.picture,
    ).toEqual(none);
    const preview = { ...row("a"), lots: lotsOf(6) };
    expect(
      buildComingUp([preview], ["a"], now, { lotsBySale: new Map() })?.rows[0]?.picture,
    ).toEqual(none);
    expect(buildComingUp([preview], ["a"], now)?.rows[0]?.picture).toEqual(none);
  });
});
