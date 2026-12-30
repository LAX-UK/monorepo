import { validateSitemapXml } from "@/lib/seo/structured-data-check/validate";
// Deliberate: pins the real XML Next renders (escaping included); if a Next upgrade moves this, update the path.
import { resolveSitemap } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { beforeEach, describe, expect, it, vi } from "vitest";

const BASE = "https://bid.example.test";

const lot = (id: string, images: string[], status: "active" | "ended" = "active") => ({
  id,
  title: `Lot ${id}`,
  status,
  endTime: new Date("2026-12-01T10:00:00Z"),
  updatedAt: new Date("2026-11-20T09:00:00Z"),
  images,
});

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException, captureMessage: vi.fn() }));

const list = vi.fn();
const fetchSales = vi.fn();
const getSitemapFreshness = vi.fn();

vi.mock("@/lib/seo/is-indexing-allowed", () => ({ isIndexingAllowedAtBuildTime: () => true }));
vi.mock("@/lib/site-url", () => ({ getSiteUrl: () => BASE }));
vi.mock("@/lib/data/http/public-catalogue.server", () => ({
  getPublicLotList: (params: unknown) => list(params),
}));
vi.mock("@/lib/data/http/artist.server", () => ({ fetchArtistsPageForSitemap: async () => [] }));
vi.mock("@/lib/data/http/sales.server", () => ({
  fetchSalesPageForSitemap: (offset: number) => fetchSales(offset),
}));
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
    captureException.mockReset();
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
        : status === "ended"
          ? [lot("e", ["uploads/lots/e.jpg"], "ended")]
          : [],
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
    expect(validateSitemapXml(xml).errors).toEqual([]);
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

  it("lists a page for each department that has one, and none for a hidden one", async () => {
    list.mockResolvedValue([]);
    const { default: sitemap } = await import("./sitemap");
    const urls = (await sitemap()).map((entry) => entry.url);

    expect(urls).toContain(`${BASE}/departments/paintings`);
    expect(urls).toContain(`${BASE}/departments/motor-cars`);
    expect(urls).not.toContain(`${BASE}/departments/jewellery`);
    expect(urls.filter((url) => url.includes("/departments/"))).toHaveLength(12);
  });

  it("asks for public lots only, in pages the API accepts", async () => {
    list.mockResolvedValue([]);
    const { default: sitemap } = await import("./sitemap");
    await sitemap();

    expect(list).toHaveBeenCalledWith({
      status: "active",
      limit: 100,
      offset: 0,
      sort: "endingAsc",
    });
    expect(list).toHaveBeenCalledWith({
      status: "ended",
      limit: 100,
      offset: 0,
      sort: "endedDesc",
    });
    expect(list).toHaveBeenCalledWith({
      status: "scheduled",
      limit: 100,
      offset: 0,
      sort: "endingAsc",
    });
    expect(Math.max(...list.mock.calls.map(([params]) => params.limit))).toBeLessThanOrEqual(100);
  });

  it("walks every page of lots and sales, and dates each lot by its last change", async () => {
    const full = Array.from({ length: 100 }, (_, n) => lot(`a${n}`, []));
    list.mockImplementation(async ({ status, offset }: { status: string; offset: number }) => {
      if (status !== "active") return [];
      return offset === 0 ? full : [lot("a-last", [])];
    });
    const fullSales = Array.from({ length: 100 }, (_, n) => ({ id: `s${n}`, title: `Sale ${n}` }));
    fetchSales.mockImplementation(async (offset: number) =>
      offset === 0 ? fullSales : [{ id: "s-last", title: "Last sale" }],
    );

    const { default: sitemap } = await import("./sitemap");
    const entries = await sitemap();

    expect(entries.filter((e) => e.url.includes("/lot/"))).toHaveLength(101);
    expect(entries.filter((e) => e.url.includes("/sales/"))).toHaveLength(101);
    const entry = entries.find((e) => e.url.includes("a-last") || e.url.endsWith("/a-last"));
    expect(entry?.lastModified).toEqual(new Date("2026-11-20T09:00:00Z"));
    expect(captureException).not.toHaveBeenCalled();
  });

  it("reports a failed read and still serves the rows fetched before it", async () => {
    const full = Array.from({ length: 100 }, (_, n) => lot(`a${n}`, []));
    list.mockImplementation(async ({ status, offset }: { status: string; offset: number }) => {
      if (status !== "active") return [];
      if (offset === 0) return full;
      throw new Error("Failed to load lots: 503");
    });

    const { default: sitemap } = await import("./sitemap");
    const entries = await sitemap();

    expect(entries.filter((e) => e.url.includes("/lot/"))).toHaveLength(100);
    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException.mock.calls[0]?.[1]).toMatchObject({
      tags: { area: "sitemap", list: "lots-active" },
    });
  });

  it("lists only what the public read returns, never the session's wider list", async () => {
    list.mockImplementation(async ({ status }: { status: string }) =>
      status === "active" ? [lot("shown", [])] : [],
    );
    const { default: sitemap } = await import("./sitemap");
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls.filter((u) => u.includes("/lot/"))).toHaveLength(1);
    for (const [params] of list.mock.calls) {
      expect(["scheduled", "active", "ended"]).toContain(params.status);
    }
  });

  it("lists a lot once when it comes back in both the scheduled and the active list", async () => {
    list.mockImplementation(async ({ status }: { status: string }) =>
      status === "scheduled" || status === "active" ? [lot("atg-1", [])] : [],
    );
    const { default: sitemap } = await import("./sitemap");
    const entries = await sitemap();

    expect(entries.filter((e) => e.url.includes("atg-1"))).toHaveLength(1);
  });

  it("leaves lastmod off entries that have no real date", async () => {
    list.mockResolvedValue([]);
    const { default: sitemap } = await import("./sitemap");
    const home = (await sitemap()).find((e) => e.url === BASE);
    expect(home).toBeDefined();
    expect(home?.lastModified).toBeUndefined();
  });
});
