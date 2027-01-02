import type { HomeSections } from "@/lib/home-sections/types";
import { describe, expect, it } from "vitest";
import { homeSectionsForViewer } from "./sections-for-viewer";

const card = (id: string, external?: true) => ({
  id,
  watchable: true,
  line: external ? { external } : {},
});
const rail = { lots: [card("lax"), card("partner", true)] };
const sections = { bidNow: rail, highlights: rail, topLotsOfSale: rail } as unknown as HomeSections;

describe("homeSectionsForViewer", () => {
  it("leaves a client's or visitor's sections as they are", () => {
    expect(homeSectionsForViewer(sections, true)).toBe(sections);
  });

  it("gives staff no Watch on a lot run on ATG, in every lot section", () => {
    const seen = homeSectionsForViewer(sections, false);
    for (const key of ["bidNow", "highlights", "topLotsOfSale"] as const) {
      expect(seen[key]?.lots.map((lot) => lot.watchable)).toEqual([true, false]);
    }
  });

  it("covers any section that carries lot cards, and leaves the others as they are", () => {
    const comingUp = { rows: [], seeAll: { label: "See all", href: "/sales" } };
    const seen = homeSectionsForViewer(
      { notableResults: rail, comingUp } as unknown as HomeSections,
      false,
    );
    expect(seen.notableResults?.lots.map((lot) => lot.watchable)).toEqual([true, false]);
    expect(seen.comingUp).toBe(comingUp);
  });

  it("adds no section that was not there", () => {
    expect(homeSectionsForViewer({}, false)).toEqual({});
  });
});
