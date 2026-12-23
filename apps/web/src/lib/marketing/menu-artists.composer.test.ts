import type { PublicArtistDirectoryRow } from "@auction/types";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FEATURED_MENU_ARTISTS_QUERY,
  type MenuArtistDirectory,
  UPCOMING_MENU_ARTISTS_QUERY,
  composeMenuArtists,
} from "./menu-artists.composer";
import { directoryRow } from "./menu-artists.fixtures";

const withWork = (id: string, featured = false): PublicArtistDirectoryRow =>
  directoryRow(id, { featured, workImageUrl: `https://img/${id}.jpg` });

afterEach(() => {
  vi.useRealTimers();
});

describe("composeMenuArtists", () => {
  it("asks for featured artists and for artists with lots on sale or coming up, most lots first", async () => {
    const directory = vi.fn<MenuArtistDirectory>(async (params) => ({
      rows: params.featuredOnly ? [withWork("f1", true)] : [withWork("f1"), withWork("u1")],
    }));
    const tiles = await composeMenuArtists(directory);
    expect(directory).toHaveBeenCalledWith(FEATURED_MENU_ARTISTS_QUERY);
    expect(directory).toHaveBeenCalledWith(UPCOMING_MENU_ARTISTS_QUERY);
    expect(FEATURED_MENU_ARTISTS_QUERY).toMatchObject({
      featuredOnly: true,
      sort: "popular",
      limit: 6,
    });
    expect(UPCOMING_MENU_ARTISTS_QUERY).toMatchObject({
      hasUpcoming: true,
      sort: "popular",
      limit: 12,
    });
    expect(tiles.map((t) => t.id)).toEqual(["f1", "u1"]);
  });

  it("returns none when the catalogue has no artists", async () => {
    expect(await composeMenuArtists(async () => ({ rows: [] }))).toEqual([]);
  });

  it("returns none when both reads come back empty, as the reader does on a failure", async () => {
    const directory: MenuArtistDirectory = async () => ({ rows: [] });
    expect(await composeMenuArtists(directory)).toEqual([]);
  });

  it("builds the row from the upcoming read alone when the featured read comes back empty", async () => {
    const directory: MenuArtistDirectory = async (params) => ({
      rows: params.featuredOnly ? [] : [withWork("u1"), withWork("u2")],
    });
    expect((await composeMenuArtists(directory)).map((t) => t.id)).toEqual(["u1", "u2"]);
  });

  it("returns none if a read throws anyway", async () => {
    const directory: MenuArtistDirectory = async () => {
      throw new Error("down");
    };
    expect(await composeMenuArtists(directory)).toEqual([]);
  });

  it("returns none when the catalogue is slower than the cap", async () => {
    vi.useFakeTimers();
    const directory: MenuArtistDirectory = () => new Promise(() => {});
    const pending = composeMenuArtists(directory, 1200);
    await vi.advanceTimersByTimeAsync(1199);
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual([]);
  });

  it("returns the tiles when the catalogue answers within the cap", async () => {
    vi.useFakeTimers();
    const directory: MenuArtistDirectory = async () => ({ rows: [withWork("a")] });
    const pending = composeMenuArtists(directory, 1200);
    await vi.advanceTimersByTimeAsync(0);
    expect((await pending).map((t) => t.id)).toEqual(["a"]);
  });
});
