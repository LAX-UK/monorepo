import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  allArtistWorks,
  artistWorksHref,
  artistWorksPageOf,
  artistWorksTabItems,
  parseArtistWorksPage,
  parseArtistWorksTab,
  splitArtistWorks,
} from "./artist-works";

const lot = (
  id: string,
  status: string,
  extra: {
    winnerId?: string | null;
    resultPending?: boolean;
    endTime?: string;
    atgSaleState?: "live" | "ended";
    atgClosed?: boolean;
  } = {},
) => ({ id, status, winnerId: null, ...extra }) as unknown as Lot;

describe("splitArtistWorks", () => {
  it("puts active and scheduled lots on sale and ended lots in results", () => {
    const works = splitArtistWorks([
      lot("a", "active"),
      lot("s", "scheduled"),
      lot("sold", "ended", { winnerId: "user-1" }),
      lot("unsold", "ended"),
    ]);
    expect(works.onSale.map((l) => l.id)).toEqual(["a", "s"]);
    expect(works.results.map((l) => l.id)).toEqual(["sold", "unsold"]);
  });

  it("keeps an artist whose lots all ended unsold with results", () => {
    const works = splitArtistWorks([lot("u1", "ended"), lot("u2", "ended")]);
    expect(works.onSale).toEqual([]);
    expect(works.results.map((l) => l.id)).toEqual(["u1", "u2"]);
  });

  it("reads the outcome from list payloads that carry only hasWinner", () => {
    const listLot = (id: string, hasWinner: boolean) =>
      ({ id, status: "ended", hasWinner }) as unknown as Lot;
    const works = splitArtistWorks([listLot("sold", true), listLot("unsold", false)]);
    expect(works.results.map((l) => l.id)).toEqual(["sold", "unsold"]);
  });

  it("keeps an ended lot whose result is pending or unknown among the results", () => {
    const works = splitArtistWorks([
      lot("pending", "ended", { winnerId: "user-1", resultPending: true }),
      { id: "unknown", status: "ended" } as unknown as Lot,
    ]);
    expect(works.results.map((l) => l.id)).toEqual(["pending", "unknown"]);
    expect(works.onSale).toEqual([]);
  });

  it("counts every lot it is given once, so All matches the directory count", () => {
    const lots = [
      lot("a", "active"),
      lot("s", "scheduled"),
      lot("atg-live", "draft", { atgSaleState: "live" }),
      lot("atg-closed", "draft", { atgSaleState: "ended" }),
      lot("sold", "ended", { winnerId: "u" }),
      lot("unsold", "ended"),
      lot("pending", "ended", { resultPending: true }),
    ];
    const works = splitArtistWorks(lots);
    expect(allArtistWorks(works)).toHaveLength(lots.length);
    expect(works.onSale.map((l) => l.id)).toEqual(["a", "s", "atg-live"]);
    expect(works.results.map((l) => l.id)).toContain("atg-closed");
    expect(works.onSale.length + works.results.length).toBe(lots.length);
  });

  it("treats a closed ATG draft lot as a past result, by sale state or closed flag", () => {
    const works = splitArtistWorks([
      lot("by-state", "draft", { atgSaleState: "ended", winnerId: "u" }),
      lot("by-flag", "draft", { atgClosed: true }),
      lot("live-open", "draft", { atgSaleState: "live", atgClosed: false }),
    ]);
    expect(works.results.map((l) => l.id).sort()).toEqual(["by-flag", "by-state"]);
    expect(works.onSale.map((l) => l.id)).toEqual(["live-open"]);
  });

  it("lists a lot returned by both requests once", () => {
    const works = splitArtistWorks([
      lot("dup", "ended"),
      lot("dup", "ended"),
      lot("open", "active"),
      lot("open", "active"),
    ]);
    expect(works.results.map((l) => l.id)).toEqual(["dup"]);
    expect(works.onSale.map((l) => l.id)).toEqual(["open"]);
  });

  it("orders results by end time, newest first", () => {
    const works = splitArtistWorks([
      lot("old", "ended", { endTime: "2024-01-01T00:00:00Z" }),
      lot("new", "ended", { winnerId: "u", endTime: "2025-06-01T00:00:00Z" }),
      lot("mid", "ended", { endTime: "2024-09-01T00:00:00Z" }),
    ]);
    expect(works.results.map((l) => l.id)).toEqual(["new", "mid", "old"]);
  });
});

describe("parseArtistWorksTab", () => {
  it("defaults to all", () => {
    expect(parseArtistWorksTab(undefined)).toBe("all");
    expect(parseArtistWorksTab("nonsense")).toBe("all");
  });
  it("reads results and on-sale, including from a repeated parameter", () => {
    expect(parseArtistWorksTab("results")).toBe("results");
    expect(parseArtistWorksTab("on-sale")).toBe("on-sale");
    expect(parseArtistWorksTab(["results", "x"])).toBe("results");
  });
});

describe("allArtistWorks", () => {
  it("lists on-sale lots first, then results newest ended first", () => {
    const works = splitArtistWorks([
      lot("old", "ended", { winnerId: "u", endTime: "2024-01-01T00:00:00Z" }),
      lot("live", "active"),
      lot("new", "ended", { winnerId: "u", endTime: "2025-01-01T00:00:00Z" }),
      lot("soon", "scheduled"),
    ]);
    expect(allArtistWorks(works).map((l) => l.id)).toEqual(["live", "soon", "new", "old"]);
  });
});

describe("artistWorksTabItems", () => {
  it("orders All, On sale, Past results with real addresses and counts above zero", () => {
    const items = artistWorksTabItems({
      profilePath: "/artist/x/1",
      works: { onSale: [lot("c", "active")], results: [lot("a", "ended"), lot("b", "ended")] },
    });
    expect(items).toEqual([
      { id: "all", label: "All", href: "/artist/x/1#works", count: 3 },
      { id: "on-sale", label: "On sale", href: "/artist/x/1?tab=on-sale#works", count: 1 },
      { id: "results", label: "Past results", href: "/artist/x/1?tab=results#works", count: 2 },
    ]);
  });
  it("leaves counts out at zero", () => {
    const items = artistWorksTabItems({
      profilePath: "/artist/x/1",
      works: { onSale: [], results: [] },
    });
    expect(items.every((i) => !("count" in i))).toBe(true);
  });
});

describe("artist works pages", () => {
  const lots = Array.from({ length: 50 }, (_, i) => lot(`l${i}`, "ended"));

  it("reads ?page= as a whole number from 1", () => {
    expect(parseArtistWorksPage(undefined)).toBe(1);
    expect(parseArtistWorksPage("0")).toBe(1);
    expect(parseArtistWorksPage("-2")).toBe(1);
    expect(parseArtistWorksPage("x")).toBe(1);
    expect(parseArtistWorksPage("3")).toBe(3);
    expect(parseArtistWorksPage(["2", "5"])).toBe(2);
  });

  it("slices a page and clamps one past the end to the last page", () => {
    const first = artistWorksPageOf(lots, 1);
    expect(first.lots).toHaveLength(24);
    expect(first.totalPages).toBe(3);
    const last = artistWorksPageOf(lots, 99);
    expect(last.page).toBe(3);
    expect(last.lots.map((l) => l.id)).toEqual(["l48", "l49"]);
    expect(artistWorksPageOf([], 1)).toEqual({ lots: [], page: 1, totalPages: 1 });
  });

  it("gives each tab and page a real address", () => {
    const base = "/artist/henry-lisle/artist-1";
    expect(artistWorksHref(base, "all")).toBe(`${base}#works`);
    expect(artistWorksHref(base, "all", 2)).toBe(`${base}?page=2#works`);
    expect(artistWorksHref(base, "results", 3)).toBe(`${base}?tab=results&page=3#works`);
    expect(artistWorksHref(base, "on-sale", 1)).toBe(`${base}?tab=on-sale#works`);
  });
});
