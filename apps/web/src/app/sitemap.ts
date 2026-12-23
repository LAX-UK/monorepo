import {
  ARTIST_DIRECTORY_PRESETS,
  DECADE_SEGMENTS,
  KIND_SEGMENTS,
  NATIONALITY_SEGMENTS,
} from "@/lib/artists/directory-presets";
import { fetchArtistsPageForSitemap } from "@/lib/data/http/artist.server";
import { fetchPressHubMeta, getServerPressArchiveReader } from "@/lib/data/http/press.server";
import { getPublicLotList } from "@/lib/data/http/public-catalogue.server";
import { fetchSalesPageForSitemap } from "@/lib/data/http/sales.server";
import { browsableDepartments, departmentPagePath } from "@/lib/departments/department-pages";
import { isIndexingAllowedAtBuildTime } from "@/lib/seo/is-indexing-allowed";
import { buildPressHubSitemapEntry } from "@/lib/seo/press/sitemap";
import { lotSitemapImages, sitemapImageLoc } from "@/lib/seo/sitemap-image";
import { SITEMAP_PAGE_SIZE, collectSitemapRows } from "@/lib/seo/sitemap-pages";
import { artistPath, lotPath, salePath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import type { MetadataRoute } from "next";

// Generate at request time so the production origin env and live catalogue data
// are available; a build without these produced an empty sitemap.
export const dynamic = "force-dynamic";

const STATIC_PATHS = [
  "",
  "/search",
  "/results",
  "/about",
  "/buy",
  "/sell",
  "/sell/how-to-sell",
  "/sell/estate",
  "/sell/corporate",
  "/sell/prints",
  "/sell/watches",
  "/sell/motor-cars",
  "/sell/private-sales",
  "/contact",
  "/legal",
  "/privacy",
  "/cookies",
  "/terms",
  "/shipping",
  "/faq",
  "/sales",
  "/press",
] as const;

/** A sitemap file holds at most 50,000 URLs; the lists below share what the directory pages leave. */
const MAX_LOT_URLS = 40_000;
const MAX_SALE_URLS = 2_000;
const MAX_ARTIST_URLS = 5_000;

const LETTER_SEGMENTS = "abcdefghijklmnopqrstuvwxyz".split("").concat(["other"]);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isIndexingAllowedAtBuildTime()) return [];

  const base = getSiteUrl();

  const staticRoutes: MetadataRoute.Sitemap = STATIC_PATHS.filter((path) => path !== "/press").map(
    (path) => ({
      url: `${base}${path}`,
      changeFrequency: path === "" ? "daily" : "weekly",
      priority: path === "" ? 1 : 0.6,
    }),
  );

  const departments: MetadataRoute.Sitemap = browsableDepartments().map(({ slug }) => ({
    url: `${base}${departmentPagePath(slug)}`,
    changeFrequency: "daily",
    priority: 0.7,
  }));

  // The public, session-free read: the sitemap is the same for everyone, and the API leaves out
  // drafts, withdrawn and voided lots and lots of a sale the public cannot see.
  // An ATG lot is in both the scheduled and the active list while its sale is live.
  const seenLots = new Set<string>();
  const readLots = (
    status: "scheduled" | "active" | "ended",
    sort: "endingAsc" | "endedDesc",
    maxRows: number,
  ) =>
    collectSitemapRows({
      label: `lots-${status}`,
      readPage: (offset) => getPublicLotList({ status, limit: SITEMAP_PAGE_SIZE, offset, sort }),
      keyOf: (lot) => lot.id,
      maxRows,
      seen: seenLots,
    });
  const [scheduled, active, ended, saleList, artistList, pressFreshness, pressMeta] =
    await Promise.all([
      readLots("scheduled", "endingAsc", MAX_LOT_URLS / 4),
      readLots("active", "endingAsc", MAX_LOT_URLS / 4),
      readLots("ended", "endedDesc", MAX_LOT_URLS / 2),
      collectSitemapRows({
        label: "sales",
        readPage: fetchSalesPageForSitemap,
        keyOf: (sale) => sale.id,
        maxRows: MAX_SALE_URLS,
      }),
      collectSitemapRows({
        label: "artists",
        readPage: fetchArtistsPageForSitemap,
        keyOf: (artist) => artist.id,
        maxRows: MAX_ARTIST_URLS,
      }),
      getServerPressArchiveReader()
        .getSitemapFreshness()
        .catch(() => []),
      fetchPressHubMeta().catch(() => ({
        total: 0,
        archiveTotal: 0,
        outletCount: 0,
        lastUpdated: null,
        availableYears: [],
      })),
    ]);

  const lots: MetadataRoute.Sitemap = [...scheduled.rows, ...active.rows, ...ended.rows].map(
    (lot) => {
      const images = lotSitemapImages(lot.images, base);
      return {
        url: `${base}${lotPath(lot)}`,
        lastModified: lot.updatedAt,
        changeFrequency: lot.status === "ended" ? "monthly" : "hourly",
        priority: lot.status === "ended" ? 0.5 : 0.9,
        ...(images.length > 0 ? { images } : {}),
      };
    },
  );

  const freshnessBySaleId = new Map(pressFreshness.map((row) => [row.saleId, row]));
  const sales: MetadataRoute.Sitemap = saleList.rows.map((sale) => {
    const fresh = freshnessBySaleId.get(sale.id);
    const preview = sitemapImageLoc(fresh?.previewImageSrc, base);
    return {
      url: `${base}${salePath(sale)}`,
      ...(fresh?.lastModified ? { lastModified: fresh.lastModified } : {}),
      changeFrequency: "daily" as const,
      priority: 0.65,
      ...(preview ? { images: [preview] } : {}),
    };
  });
  const pressHub = buildPressHubSitemapEntry(base, pressMeta);
  const artists: MetadataRoute.Sitemap = artistList.rows.map((artist) => ({
    url: `${base}${artistPath(artist)}`,
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  // Directory slices: each canonical preset path is its own indexable page,
  // so we surface them to crawlers. They carry no `lastModified`: a made-up
  // "now" would tell crawlers everything changed on every fetch.
  // `ARTIST_DIRECTORY_PRESETS` already covers `/artists`, `/artists/featured`,
  // `/artists/living`, `/artists/historical`, and the four kind paths, so we
  // only spread it once and add letter + decade slices on top.
  // Kind directory slices beyond the four curated presets (designers, mints,
  // authors, producers, …). The curated kind paths are already in
  // `ARTIST_DIRECTORY_PRESETS`, so filter those out to avoid duplicates.
  const curatedKindPaths = new Set(
    ARTIST_DIRECTORY_PRESETS.map((p) => p.canonicalPath).filter((path) =>
      path.startsWith("/artists/kind/"),
    ),
  );
  const extraKindSlices = KIND_SEGMENTS.map((slug) => `/artists/kind/${slug}`).filter(
    (path) => !curatedKindPaths.has(path),
  );

  const directorySlices: MetadataRoute.Sitemap = [
    ...ARTIST_DIRECTORY_PRESETS.map((p) => ({
      url: `${base}${p.canonicalPath}`,
      changeFrequency: "weekly" as const,
      priority: p.id === "all" ? 0.7 : 0.6,
    })),
    ...extraKindSlices.map((path) => ({
      url: `${base}${path}`,
      changeFrequency: "weekly" as const,
      priority: 0.55,
    })),
    ...NATIONALITY_SEGMENTS.map((n) => ({
      url: `${base}/artists/nationality/${n.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.55,
    })),
    ...DECADE_SEGMENTS.map((decade) => ({
      url: `${base}/artists/decade/${decade}`,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
    ...LETTER_SEGMENTS.map((letter) => ({
      url: `${base}/artists/letter/${letter}`,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
  ];

  return [
    ...staticRoutes,
    ...departments,
    pressHub,
    ...sales,
    ...artists,
    ...directorySlices,
    ...lots,
  ];
}
