import { hangLot } from "@/lib/hang/hang-fixtures";
import { buildNotableResults } from "@/lib/home-sections/notable-results";
import { describe, expect, it } from "vitest";

const now = new Date("2026-11-24T12:00:00.000Z");
const sold = (n: number) =>
  hangLot({
    id: `n${n}`,
    status: "ended",
    hasWinner: true,
    currentPrice: `${n * 100}.00`,
    images: [`/img/n${n}.jpg`],
    artistId: `a${n}`,
  });
const build = (count: number) =>
  buildNotableResults({
    lots: Array.from({ length: count }, (_, i) => sold(i + 1)),
    saleOf: () => null,
    artistNames: { a8: "Elise Marlowe" },
    now,
  });
const ids = (count: number) => build(count)?.lots.map((lot) => lot.id);

describe("buildNotableResults", () => {
  it("says what the spec says, and links to all results", () => {
    expect(build(4)).toMatchObject({
      heading: "Notable results",
      subtitle: "The highest prices at LAX Bid in the last 12 months",
      seeAll: { href: "/results", label: "All results" },
    });
  });

  it("is hidden with fewer than four lots", () => {
    expect(build(3)).toBeNull();
  });

  it("shows the lots the pool placed, whole rows already, without cutting them again", () => {
    expect(ids(4)).toHaveLength(4);
    expect(ids(8)).toHaveLength(8);
  });

  it("shows two rows for eight lots, highest hammer price first, as lot cards", () => {
    expect(ids(8)).toEqual(["n8", "n7", "n6", "n5", "n4", "n3", "n2", "n1"]);
    expect(build(8)?.lots[0]).toMatchObject({ artistName: "Elise Marlowe", status: "ended" });
  });
});
