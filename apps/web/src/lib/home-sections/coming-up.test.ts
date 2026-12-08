import { hangLot, hangSale } from "@/lib/hang/hang-fixtures";
import { buildComingUp } from "@/lib/home-sections/coming-up";
import { saleListRow } from "@/lib/sale-list-row";
import { describe, expect, it } from "vitest";

const now = new Date("2026-11-01T12:00:00.000Z");
const scheduled = (id: string, over: Parameters<typeof hangSale>[0], lotCount = 6) =>
  saleListRow(hangSale({ id, status: "scheduled", ...over }), [], lotCount);

describe("buildComingUp", () => {
  it("lists each sale by its day and month, with the weekday and time beneath", () => {
    const rows = [
      scheduled("near", {
        title: "Winter evening sale",
        startTime: new Date("2026-11-10T18:00:00.000Z"),
        deliveryMode: "onsite",
        locationCity: "London",
      }),
    ];
    expect(buildComingUp(rows, ["near"], now)?.rows[0]).toMatchObject({
      dateMain: "10 Nov",
      dateSub: "Tue · 18:00 GMT",
      dateYear: null,
      title: "Winter evening sale",
      meta: "In the room, London · 6 lots",
      consign: null,
    });
  });

  it("names the year only when the sale is not this year", () => {
    const rows = [
      scheduled("dec", { startTime: new Date("2026-12-24T10:00:00.000Z") }),
      scheduled("jan", { startTime: new Date("2027-01-25T10:00:00.000Z") }),
    ];
    const list = buildComingUp(rows, ["dec", "jan"], now);
    expect(list?.rows.map((r) => [r.dateMain, r.dateYear])).toEqual([
      ["24 Dec", null],
      ["25 Jan", "2027"],
    ]);
  });

  it("dates a sale in London time across the clock change", () => {
    const summer = [scheduled("s", { startTime: new Date("2027-06-10T09:00:00.000Z") })];
    expect(buildComingUp(summer, ["s"], now)?.rows[0]).toMatchObject({
      dateMain: "10 Jun",
      dateSub: "Thu · 10:00 BST",
    });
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

  it("is hidden with no sale to show", () => {
    expect(buildComingUp([], [], now)).toBeNull();
  });
});

describe("buildComingUp strips", () => {
  const lotsOf = (n: number, over: Record<string, unknown> = {}) =>
    Array.from({ length: n }, (_, i) =>
      hangLot({
        id: `${over.prefix ?? "x"}${i}`,
        saleId: "a",
        lotNumber: i,
        status: "scheduled",
        categoryId: `d${i}`,
      }),
    );
  const row = (id: string) =>
    scheduled(id, { startTime: new Date("2026-11-10T18:00:00.000Z") }, 20);

  it("gives each card a strip from its own lots, with the +N for a row", () => {
    const list = buildComingUp([row("a"), row("b")], ["a", "b"], now, {
      lotsBySale: new Map([["a", lotsOf(6)]]),
    });
    expect(list?.rows[0]?.strip?.lots).toHaveLength(4);
    expect(list?.rows[0]?.strip?.moreCount).toBe(16);
    expect(list?.rows[1]?.strip).toBeNull();
  });

  it("takes the claimed lots out of the pool", () => {
    const lots = lotsOf(5);
    const list = buildComingUp([row("a")], ["a"], now, {
      lotsBySale: new Map([["a", lots]]),
      claimed: new Set(["x0", "x1"]),
    });
    expect(list?.rows[0]?.strip).toBeNull();
  });

  it("shows no strip when the sale's lot read is missing, not one from its sales-list preview", () => {
    const preview = scheduled("a", { startTime: new Date("2026-11-10T18:00:00.000Z") }, 20);
    const withPreview = { ...preview, lots: lotsOf(6) };
    const list = buildComingUp([withPreview], ["a"], now, { lotsBySale: new Map() });
    expect(list?.rows[0]?.strip).toBeNull();
    expect(buildComingUp([withPreview], ["a"], now)?.rows[0]?.strip).toBeNull();
  });

  it("a sale with no lots has no strip", () => {
    const empty = scheduled("e", { startTime: new Date("2026-11-10T18:00:00.000Z") }, 0);
    expect(buildComingUp([empty], ["e"], now)?.rows[0]?.strip).toBeNull();
  });
});
