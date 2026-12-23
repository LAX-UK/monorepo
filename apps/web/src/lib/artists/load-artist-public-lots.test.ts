import type { ListLotsParams } from "@/lib/data/contracts";
import type { Lot } from "@auction/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allArtistWorks, splitArtistWorks } from "./artist-works";
import {
  ARTIST_LOTS_CEILING,
  ARTIST_LOTS_REQUEST_SIZE,
  loadArtistPublicLots,
} from "./load-artist-public-lots";

type Row = { id: string; status: string; endTime: string; hidden?: boolean };

const day = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString();

/**
 * A stand-in for the public lot list: it applies what the API applies to a public read (a hidden
 * lot is never listed) and the limit, offset and sort a request names, and counts its requests.
 */
function fakeReader(rows: readonly Row[]) {
  const calls: ListLotsParams[] = [];
  return {
    calls,
    async list(params: ListLotsParams): Promise<Lot[]> {
      calls.push(params);
      const matching = rows.filter((r) => !r.hidden && r.status === params.status);
      matching.sort((a, b) =>
        params.sort === "endedDesc"
          ? b.endTime.localeCompare(a.endTime)
          : a.endTime.localeCompare(b.endTime),
      );
      const offset = params.offset ?? 0;
      return matching.slice(offset, offset + (params.limit ?? 20)) as unknown as Lot[];
    },
  };
}

const many = (count: number, status: string, prefix: string): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${String(i).padStart(3, "0")}`,
    status,
    endTime: day(i),
  }));

afterEach(() => vi.restoreAllMocks());

describe("loadArtistPublicLots", () => {
  it("pages past 24 lots until the list is exhausted", async () => {
    const reader = fakeReader(many(230, "ended", "e"));
    const lots = await loadArtistPublicLots(reader, "artist-1");
    expect(lots).toHaveLength(230);
    expect(new Set(lots.map((l) => l.id)).size).toBe(230);
    const ended = reader.calls.filter((c) => c.status === "ended");
    expect(ended.map((c) => c.offset)).toEqual([0, 100, 200]);
    expect(
      ended.every((c) => c.limit === ARTIST_LOTS_REQUEST_SIZE && c.artistId === "artist-1"),
    ).toBe(true);
  });

  it("makes one request per status when each fits one page", async () => {
    const reader = fakeReader([
      ...many(3, "active", "a"),
      ...many(2, "scheduled", "s"),
      ...many(30, "ended", "e"),
    ]);
    const lots = await loadArtistPublicLots(reader, "artist-1");
    expect(lots).toHaveLength(35);
    expect(reader.calls.map((c) => c.status).sort()).toEqual(["active", "ended", "scheduled"]);
  });

  it("reads on-sale lots ending soonest first and ended lots newest first", async () => {
    const reader = fakeReader([...many(3, "active", "a"), ...many(3, "ended", "e")]);
    const lots = await loadArtistPublicLots(reader, "artist-1");
    expect(lots.map((l) => l.id)).toEqual(["a-000", "a-001", "a-002", "e-002", "e-001", "e-000"]);
  });

  it("lists a lot that two statuses both return once", async () => {
    const draft = { id: "atg-draft", status: "draft", endTime: day(1) } as unknown as Lot;
    const lots = await loadArtistPublicLots(
      { list: async (p) => (p.status === "ended" ? [] : [draft]) },
      "artist-1",
    );
    expect(lots.map((l) => l.id)).toEqual(["atg-draft"]);
  });

  it("stops at the ceiling per status and logs it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const reader = fakeReader(many(ARTIST_LOTS_CEILING + 40, "ended", "e"));
    const lots = await loadArtistPublicLots(reader, "artist-1");
    expect(lots).toHaveLength(ARTIST_LOTS_CEILING);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("does not log when an artist has exactly one full page less than the ceiling", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await loadArtistPublicLots(
      fakeReader(many(ARTIST_LOTS_REQUEST_SIZE, "ended", "e")),
      "artist-1",
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it("never includes a lot the public list hides", async () => {
    const reader = fakeReader([
      ...many(2, "active", "a"),
      { id: "draft", status: "draft", endTime: day(1) },
      { id: "cancelled", status: "cancelled", endTime: day(1) },
      { id: "test-sale", status: "ended", endTime: day(1), hidden: true },
      { id: "deleted", status: "active", endTime: day(1), hidden: true },
      ...many(2, "ended", "e"),
    ]);
    const ids = (await loadArtistPublicLots(reader, "artist-1")).map((l) => l.id);
    expect(ids).not.toContain("draft");
    expect(ids).not.toContain("cancelled");
    expect(ids).not.toContain("test-sale");
    expect(ids).not.toContain("deleted");
    expect(ids).toHaveLength(4);
  });

  it("gives an All tab as large as the directory's public lot count", async () => {
    const rows: Row[] = [
      ...many(4, "active", "a"),
      ...many(3, "scheduled", "s"),
      ...many(130, "ended", "e"),
      { id: "hidden", status: "ended", endTime: day(2), hidden: true },
    ];
    // The directory counts every public lot: not hidden, and active, scheduled or ended.
    const directoryCount = rows.filter(
      (r) => !r.hidden && ["active", "scheduled", "ended"].includes(r.status),
    ).length;
    const lots = await loadArtistPublicLots(fakeReader(rows), "artist-1");
    expect(allArtistWorks(splitArtistWorks(lots))).toHaveLength(directoryCount);
    expect(directoryCount).toBe(137);
  });
});
