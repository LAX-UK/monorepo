// Deliberate: pins the real XML Next renders (escaping included); if a Next upgrade moves this, update the path.
import { resolveSitemap } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { beforeEach, describe, expect, it, vi } from "vitest";

const BASE = "https://bid.example.test";

const lot = (id: string, images: string[], status: "active" | "ended" = "active") => ({
  id,
  title: `Lot ${id}`,
  status,
  endTime: new Date("2026-12-01T10:00:00Z"),
  images,
});

const list = vi.fn();
const fetchSales = vi.fn();
const getSitemapFreshness = vi.fn();

vi.mock("@/lib/seo/is-indexing-allowed", () => ({ isIndexingAllowedAtBuildTime: () => true }));
vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => BASE }));
vi.mock("@/lib/catalog/catalog.server", () => ({
  getServerLotReader: async () => ({ list }),
}));
vi.mock("@/lib/data/http/artist.server", () => ({ fetchArtistsForSitemap: async () => [] }));
vi.mock("@/lib/data/http/sales.server", () => ({ fetchSalesForSitemap: () => fetchSales() }));
vi.mock("@/lib/data/http/press.server", () => ({
  fetchPressHubMeta: async () => ({
    total: 0,
    archiveTotal: 0,
    outletCount: 0,
    lastUpdated: null,
    availableYears: [],
  }),
  getServerPressArchiveReader: () => ({ getSitemapFreshness: () => getSitemapFreshness() }),
}));

describe("sitemap lot images", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
    list.mockReset();
    fetchSales.mockResolvedValue([]);
    getSitemapFreshness.mockResolvedValue([]);
  });

  it("emits one absolute image:loc per lot from its main picture", async () => {
    list.mockImplementation(async ({ status }: { status: string }) =>
      status === "active"
        ? [
            lot("a", ["uploads/lots/a-1.jpg", "uploads/lots/a-2.jpg"]),
            lot("b", ["/lots/b.jpg"]),
            lot("c", ["https://cdn.example.test/c.jpg"]),
            lot("d", []),
          ]
        : [lot("e", ["uploads/lots/e.jpg"], "ended")],
    );

    const { default: sitemap } = await import("./sitemap");
    const xml = resolveSitemap(await sitemap());

    const locs = [...xml.matchAll(/<image:loc>(.*?)<\/image:loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(
      expect.arrayContaining([
        "https://media.example.test/uploads/lots/a-1.jpg",
        `${BASE}/lots/b.jpg`,
        "https://cdn.example.test/c.jpg",
        "https://media.example.test/uploads/lots/e.jpg",
      ]),
    );
    expect(locs).toHaveLength(4);
    expect(xml).not.toContain("a-2.jpg");
    expect(locs.every((loc) => loc?.startsWith("https://"))).toBe(true);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
  });

  it("escapes & in image URLs so the sitemap stays well-formed", async () => {
    list.mockImplementation(async ({ status }: { status: string }) =>
      status === "active" ? [lot("a", ["https://cdn.example.test/a.jpg?w=1&h=2"])] : [],
    );

    const { default: sitemap } = await import("./sitemap");
    const xml = resolveSitemap(await sitemap());

    expect(xml).toContain("<image:loc>https://cdn.example.test/a.jpg?w=1&amp;h=2</image:loc>");
    expect(xml).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;)/);
  });

  it("gives sale entries an absolute image:loc from a root-relative preview", async () => {
    list.mockResolvedValue([]);
    fetchSales.mockResolvedValue([{ id: "s1", slug: "autumn", title: "Autumn" }]);
    getSitemapFreshness.mockResolvedValue([
      {
        saleId: "s1",
        lastModified: new Date("2026-11-01T00:00:00Z"),
        previewImageSrc: "/images/x.jpg",
      },
    ]);

    const { default: sitemap } = await import("./sitemap");
    const xml = resolveSitemap(await sitemap());

    expect(xml).toContain(`<image:loc>${BASE}/images/x.jpg</image:loc>`);
  });

  it("keeps the existing limits and published filters", async () => {
    list.mockResolvedValue([]);
    const { default: sitemap } = await import("./sitemap");
    await sitemap();

    expect(list).toHaveBeenCalledWith({
      status: "active",
      limit: 500,
      offset: 0,
      sort: "endingAsc",
    });
    expect(list).toHaveBeenCalledWith({
      status: "ended",
      limit: 500,
      offset: 0,
      sort: "endedDesc",
    });
  });
});
