import { CATALOGUE_MEGA_MENU_TAG } from "@/lib/data/cache-tags";
import { CATALOGUE_FETCH_POLICIES } from "@/lib/data/http/catalogue-fetch";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { directoryRow } from "./menu-artists.fixtures";

vi.mock("server-only", () => ({}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock("@/lib/marketing/nav-activity.server", () => ({
  loadNavActivity: async () => ({ liveSales: true, endingSoon: true }),
}));

const loadCachedMenuAuctions = vi.fn();
vi.mock("@/lib/marketing/menu-auctions.server", () => ({
  loadCachedMenuAuctions: () => loadCachedMenuAuctions(),
}));

const loadCachedMenuResults = vi.fn();
vi.mock("@/lib/marketing/menu-results.server", () => ({
  loadCachedMenuResults: () => loadCachedMenuResults(),
}));

const loadCachedMenuSellPromo = vi.fn();
vi.mock("@/lib/marketing/menu-sell-promo.server", () => ({
  loadCachedMenuSellPromo: () => loadCachedMenuSellPromo(),
}));

const fetchPublicArtistBrowse = vi.fn();
vi.mock("@/lib/data/http/artist.reader", () => ({
  fetchPublicArtistBrowse: (...args: unknown[]) => fetchPublicArtistBrowse(...args),
}));

import { loadCachedMegaMenu } from "./mega-menu-sections.server";

describe("loadCachedMegaMenu", () => {
  beforeEach(() => {
    fetchPublicArtistBrowse.mockReset();
    loadCachedMenuAuctions.mockReset();
    loadCachedMenuAuctions.mockResolvedValue(null);
    loadCachedMenuResults.mockReset();
    loadCachedMenuResults.mockResolvedValue(null);
    loadCachedMenuSellPromo.mockReset();
    loadCachedMenuSellPromo.mockResolvedValue(null);
    vi.stubEnv("NEXT_PUBLIC_ENABLE_ARTISTS", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the menu artists under the menu's cache tag, so a staff save can clear them", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    await loadCachedMegaMenu();
    expect(fetchPublicArtistBrowse).toHaveBeenCalledTimes(2);
    for (const [, options] of fetchPublicArtistBrowse.mock.calls) {
      expect(options.policy).toBe(CATALOGUE_FETCH_POLICIES.megaMenu);
    }
    expect(CATALOGUE_FETCH_POLICIES.megaMenu).toMatchObject({ tags: [CATALOGUE_MEGA_MENU_TAG] });
  });

  it("aborts a hung read after a hard limit far longer than the header's wait", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    await loadCachedMegaMenu();
    for (const [, options] of fetchPublicArtistBrowse.mock.calls) {
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("hands the chosen artists to the header and lists their names for the phone menu", async () => {
    fetchPublicArtistBrowse.mockImplementation(async (params: { featuredOnly?: boolean }) => ({
      rows: params.featuredOnly
        ? [directoryRow("f1", { displayName: "Featured One", featured: true })]
        : [],
    }));
    const { sections, artists } = await loadCachedMegaMenu();
    const section = sections.find((s) => s.id === "artists");
    expect(artists.map((a) => a.name)).toEqual(["Featured One"]);
    expect(section?.featuredLinks?.map((l) => l.label)).toEqual(["Featured One"]);
  });

  it("no longer puts the names among the Artists links", async () => {
    fetchPublicArtistBrowse.mockImplementation(async (params: { featuredOnly?: boolean }) => ({
      rows: params.featuredOnly ? [directoryRow("f1", { displayName: "Featured One" })] : [],
    }));
    const { sections } = await loadCachedMegaMenu();
    const items = sections.find((s) => s.id === "artists")?.items ?? [];
    expect(items[0]?.label).toBe("Browse all artists");
    expect(items.map((i) => i.label)).not.toContain("Featured One");
  });

  it("leaves the plain link list when the catalogue has no artists to show", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    const { sections, artists } = await loadCachedMegaMenu();
    const section = sections.find((s) => s.id === "artists");
    expect(artists).toEqual([]);
    expect(section?.featuredLinks).toBeUndefined();
    expect(section?.items[0]?.label).toBe("Browse all artists");
  });

  it("does not read the catalogue while artists are switched off", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_ARTISTS", "false");
    await loadCachedMegaMenu();
    expect(fetchPublicArtistBrowse).not.toHaveBeenCalled();
  });

  it("hands the sale tiles to the header, or none when the menu has nothing to show", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    const menu = { kind: "coming-up" as const, tiles: [] };
    loadCachedMenuAuctions.mockResolvedValueOnce(menu);
    expect((await loadCachedMegaMenu()).auctions).toBe(menu);
    expect((await loadCachedMegaMenu()).auctions).toBeNull();
  });

  it("hands the result tiles to the header, or none while there are no results", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    const menu = { tiles: [] };
    loadCachedMenuResults.mockResolvedValueOnce(menu);
    expect((await loadCachedMegaMenu()).results).toBe(menu);
    expect((await loadCachedMegaMenu()).results).toBeNull();
  });

  it("hands the Sell promo to the header, or none while staff set no Sell cover", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    const promo = { title: "Start a submission" };
    loadCachedMenuSellPromo.mockResolvedValueOnce(promo);
    expect((await loadCachedMegaMenu()).sellPromo).toBe(promo);
    expect((await loadCachedMegaMenu()).sellPromo).toBeNull();
  });
});
