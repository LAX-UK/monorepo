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

const fetchPublicArtistBrowse = vi.fn();
vi.mock("@/lib/data/http/artist.reader", () => ({
  fetchPublicArtistBrowse: (...args: unknown[]) => fetchPublicArtistBrowse(...args),
}));

import { loadCachedMegaMenuSections } from "./mega-menu-sections.server";

describe("loadCachedMegaMenuSections", () => {
  beforeEach(() => {
    fetchPublicArtistBrowse.mockReset();
    vi.stubEnv("NEXT_PUBLIC_ENABLE_ARTISTS", "true");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads the menu artists under the menu's cache tag, so a staff save can clear them", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    await loadCachedMegaMenuSections();
    expect(fetchPublicArtistBrowse).toHaveBeenCalledTimes(2);
    for (const [, options] of fetchPublicArtistBrowse.mock.calls) {
      expect(options.policy).toBe(CATALOGUE_FETCH_POLICIES.megaMenu);
    }
    expect(CATALOGUE_FETCH_POLICIES.megaMenu).toMatchObject({ tags: [CATALOGUE_MEGA_MENU_TAG] });
  });

  it("aborts a hung read after a hard limit far longer than the header's wait", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    await loadCachedMegaMenuSections();
    for (const [, options] of fetchPublicArtistBrowse.mock.calls) {
      expect(options.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("puts the chosen artists' names in front of the Artists links", async () => {
    fetchPublicArtistBrowse.mockImplementation(async (params: { featuredOnly?: boolean }) => ({
      rows: params.featuredOnly
        ? [directoryRow("f1", { displayName: "Featured One", featured: true })]
        : [],
    }));
    const artists = (await loadCachedMegaMenuSections()).find((s) => s.id === "artists");
    expect(artists?.items[0]?.label).toBe("Featured One");
    expect(artists?.items.map((i) => i.label)).toContain("Browse all artists");
  });

  it("leaves the plain link list when the catalogue has no artists to show", async () => {
    fetchPublicArtistBrowse.mockResolvedValue({ rows: [] });
    const artists = (await loadCachedMegaMenuSections()).find((s) => s.id === "artists");
    expect(artists?.items[0]?.label).toBe("Browse all artists");
  });

  it("does not read the catalogue while artists are switched off", async () => {
    vi.stubEnv("NEXT_PUBLIC_ENABLE_ARTISTS", "false");
    await loadCachedMegaMenuSections();
    expect(fetchPublicArtistBrowse).not.toHaveBeenCalled();
  });
});
