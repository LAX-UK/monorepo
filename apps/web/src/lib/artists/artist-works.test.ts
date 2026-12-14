import type { Lot } from "@auction/types";
import { describe, expect, it } from "vitest";
import {
  allArtistWorks,
  artistWorksTabItems,
  parseArtistWorksTab,
  splitArtistWorks,
} from "./artist-works";

const lot = (
  id: string,
  status: string,
  extra: { winnerId?: string | null; resultPending?: boolean; endTime?: string } = {},
) => ({ id, status, winnerId: null, ...extra }) as unknown as Lot;

describe("splitArtistWorks", () => {
  it("puts active and scheduled lots on sale and ended lots in results", () => {
    const works = splitArtistWorks([
      lot("a", "active"),
      lot("s", "scheduled"),
      lot("sold", "ended", { winnerId: "user-1" }),
      lot("unsold", "ended"),
      lot("draft", "draft"),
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

  it("leaves out a pending result, a withdrawn lot and an ended lot with no known outcome", () => {
    const works = splitArtistWorks([
      lot("pending", "ended", { winnerId: "user-1", resultPending: true }),
      lot("withdrawn", "withdrawn"),
      { id: "unknown", status: "ended" } as unknown as Lot,
    ]);
    expect(works.results).toEqual([]);
    expect(works.onSale).toEqual([]);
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
