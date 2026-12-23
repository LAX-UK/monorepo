import { CatalogViewSwitcher } from "@/components/marketing/catalog-view-switcher";
import { DataPageTitle } from "@/components/marketing/data-page-title";
import { MarketingEmptyState } from "@/components/marketing/marketing-empty-state";
import { MarketingListToolbar } from "@/components/marketing/marketing-list-toolbar";
import { MarketingPromoCta } from "@/components/marketing/marketing-promo-cta";
import { ArtistDirectoryActiveFilters } from "@/components/sections/artists/artist-directory-active-filters";
import { ArtistsDirectoryPagination } from "@/components/sections/artists/artists-directory-pagination";
import { CatalogArtistViewClient } from "@/components/sections/artists/catalog-artist-view-client";
import { artistDirectoryClearFiltersHref } from "@/lib/artists/directory-active-filters";
import type { ArtistDirectoryPreset } from "@/lib/artists/directory-presets";
import { artistDirectoryWithQuery } from "@/lib/artists/directory-url";
import { loadArtistDirectoryPage } from "@/lib/artists/load-artist-directory-page";
import { MARKETING_CATALOG_PT, MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { SELL_A_WORK_LABEL } from "@/lib/marketing/sell-flow-copy";
import { breadcrumbJsonLd, itemListJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { artistPath } from "@/lib/seo/url";
import { getSiteUrl } from "@/lib/site-url";
import { MarketingAlphabetFilter } from "@auction/marketing-ui/marketing-alphabet-filter";
import {
  MarketingDirectory,
  MarketingDirectorySearch,
} from "@auction/marketing-ui/marketing-directory";
import {
  type MarketingFilterLinkGroup,
  MarketingFilterLinkGroups,
} from "@auction/marketing-ui/marketing-filter-link-groups";
import { MarketingLinkFilterSheet } from "@auction/marketing-ui/marketing-link-filter-sheet";
import { MarketingSortLinks } from "@auction/marketing-ui/marketing-sort-links";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

const SORT_OPTIONS = [
  { value: "name_asc", label: "A–Z" },
  { value: "popular", label: "Most lots" },
  { value: "recent", label: "Recently added" },
] as const;

export type ArtistsDirectoryShellProps = {
  preset: ArtistDirectoryPreset;
  /** Resolved query record (already awaited). */
  searchParams: Record<string, string | string[] | undefined>;
};

/** Letter bucket as a path segment (`/artists/letter/a`), keeping the other filters. */
function letterHref(preservedQuery: string, letter: string | null): string {
  const query = preservedQuery ? `?${preservedQuery}` : "";
  if (letter === null) return `/artists${query}`;
  const segment = letter === "#" ? "0" : letter;
  return `/artists/letter/${segment}${query}`;
}

/** Shared server component that renders the directory for any preset.
 * Each route (`/artists`, `/artists/featured`, `/artists/kind/[kind]`, etc.) is
 * a thin wrapper that resolves a preset and forwards `searchParams` here.
 *
 * - Server-rendered (SSR + cached), so it works without JavaScript and stays crawlable.
 * - The filter rail, the mobile sheet, sort and the A–Z bar are all real links.
 * - An empty result yields a 200 with a "Clear filters" link; callers add `noindex`. */
export async function ArtistsDirectoryShell({ preset, searchParams }: ArtistsDirectoryShellProps) {
  const sp = searchParams;
  const page = await loadArtistDirectoryPage(preset, sp);
  const { params, layoutView, isAuthenticated, watchSet, browse, carry } = page;
  const { rows, total, facets } = browse;
  const { filterGroups, nationalityLinks, hasUserFilters, activeFilterCount, pagination } = page;
  const {
    q,
    sort,
    nationalityFromQuery,
    nationalityIsLocked,
    decadeFromQuery,
    decadeIsLocked,
    hasUpcoming,
  } = params;

  const baseUrl = getSiteUrl();
  const canonicalUrl = `${baseUrl}${preset.canonicalPath}`;
  const clearAllHref = preset.filter.letter
    ? artistDirectoryClearFiltersHref(preset.canonicalPath, layoutView, preset.filter.letter)
    : preset.canonicalPath;
  const crumbsLd = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Artists", path: "/artists" },
    ...(preset.canonicalPath === "/artists"
      ? []
      : [{ name: preset.heroTitle, path: preset.canonicalPath }]),
  ]);
  const itemsLd = itemListJsonLd(
    rows.map((a) => ({
      name: a.displayName,
      url: `${baseUrl}${artistPath({ id: a.id, name: a.displayName })}`,
    })),
  );

  const preservedQuery = new URLSearchParams(
    Object.fromEntries(Object.entries(carry).filter(([, v]) => v != null) as [string, string][]),
  );
  preservedQuery.delete("offset");

  const sortLinks = SORT_OPTIONS.map((o) => ({
    label: o.label,
    active: sort === o.value,
    href: artistDirectoryWithQuery(preset.canonicalPath, sp, {
      sort: o.value === "name_asc" ? null : o.value,
      offset: null,
      view: layoutView,
    }),
  }));

  const railGroups: MarketingFilterLinkGroup[] = [
    ...filterGroups,
    ...(nationalityLinks && nationalityLinks.length > 0
      ? [{ id: "nationality", title: "Top nationalities", links: nationalityLinks }]
      : []),
  ];

  const breadcrumbItems =
    preset.id === "all"
      ? [
          { label: "Home", href: "/" },
          { label: "Artists", current: true as const },
        ]
      : [
          { label: "Home", href: "/" },
          { label: "Artists", href: "/artists" },
          { label: preset.heroTitle, current: true as const },
        ];

  return (
    <MarketingDirectory
      as="div"
      className={MARKETING_CATALOG_PT}
      compactTopOnPhones
      railLabel="Artist directory filters"
      jsonLd={
        <>
          <link rel="canonical" href={canonicalUrl} />
          <script type="application/ld+json" suppressHydrationWarning>
            {jsonLdScript(crumbsLd)}
          </script>
          {rows.length > 0 ? (
            <script type="application/ld+json" suppressHydrationWarning>
              {jsonLdScript(itemsLd)}
            </script>
          ) : null}
        </>
      }
      header={
        <>
          <DataPageTitle
            title={preset.heroTitle}
            trail={breadcrumbItems}
            subtitle={preset.heroDescription}
          />
          <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col gap-6 pb-6")}>
            <div className="max-w-2xl">
              <MarketingDirectorySearch
                action={preset.canonicalPath}
                label="Search artists"
                placeholder="Name or keyword"
                defaultValue={q}
                hidden={{
                  sort: sort !== "name_asc" ? sort : undefined,
                  view: layoutView,
                  nationality:
                    nationalityFromQuery && !nationalityIsLocked ? nationalityFromQuery : undefined,
                }}
              />
            </div>
            <MarketingAlphabetFilter
              basePath="/artists"
              active={preset.filter.letter}
              hrefFor={(letter) => letterHref(preservedQuery.toString(), letter)}
              counts={facets.letters}
              includeOtherBuckets
              ariaLabel="Jump to letter"
            />
          </div>
        </>
      }
      rail={
        <MarketingFilterLinkGroups
          groups={railGroups}
          clearHref={clearAllHref}
          hasFilters={hasUserFilters}
          idPrefix="rail"
        />
      }
      toolbar={
        <MarketingListToolbar
          className="rounded-none border-x-0"
          gutter={false}
          countLabel={pagination.countLabel}
          stackTrailingOnMobile
          mobileFilterTrigger={
            <MarketingLinkFilterSheet
              activeCount={activeFilterCount}
              resultLabel={pagination.resultCountLabel}
              resetHref={clearAllHref}
            >
              <MarketingFilterLinkGroups
                groups={[
                  ...railGroups,
                  { id: "sort", title: "Sort by", links: sortLinks, selection: "single" as const },
                ]}
                clearHref={clearAllHref}
                hasFilters={hasUserFilters}
                idPrefix="sheet"
              />
            </MarketingLinkFilterSheet>
          }
          sort={<MarketingSortLinks options={sortLinks} className="hidden md:flex" />}
          trailing={<CatalogViewSwitcher routeKey="artists" value={layoutView} />}
        />
      }
      activeFilters={
        <ArtistDirectoryActiveFilters
          state={{
            canonicalPath: preset.canonicalPath,
            searchParams: sp,
            layoutView,
            ...(preset.filter.letter ? { letter: preset.filter.letter } : {}),
            ...(q ? { q } : {}),
            ...(nationalityFromQuery && !nationalityIsLocked ? { nationalityFromQuery } : {}),
            nationalityIsLocked,
            ...(decadeFromQuery && !decadeIsLocked ? { decadeFromQuery } : {}),
            decadeIsLocked,
            hasUpcoming,
            sort,
          }}
        />
      }
      footer={
        <>
          {total > 0 ? (
            <ArtistsDirectoryPagination
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              getPageHref={pagination.getPageHref}
            />
          ) : null}
          <div className="mt-10">
            <MarketingPromoCta
              title="Own a work by one of these artists?"
              description="Send it to our specialists for a valuation and a place in a coming sale."
              actions={
                <>
                  <ButtonLink Link={Link} variant="primary" href="/selling/new">
                    {SELL_A_WORK_LABEL}
                  </ButtonLink>
                  <ButtonLink Link={Link} variant="secondary" href="/sell">
                    How to sell
                  </ButtonLink>
                </>
              }
            />
          </div>
        </>
      }
    >
      {rows.length === 0 ? (
        <MarketingEmptyState
          variant="marketing"
          title="No artists match these filters"
          description="Try another letter or search, or browse every artist."
          action={
            <>
              {preset.canonicalPath !== "/artists" ? (
                <ButtonLink Link={Link} variant="primary" href={preset.canonicalPath}>
                  Clear filters
                </ButtonLink>
              ) : null}
              <ButtonLink
                Link={Link}
                variant={preset.canonicalPath !== "/artists" ? "secondary" : "primary"}
                href="/artists"
              >
                Show all artists
              </ButtonLink>
            </>
          }
        />
      ) : (
        <CatalogArtistViewClient
          initialView={layoutView}
          rows={rows}
          watchSet={watchSet}
          isAuthenticated={isAuthenticated}
          profileLinkContext={{
            fromPath: preset.canonicalPath,
            searchParams: sp,
            layoutView,
          }}
        />
      )}
    </MarketingDirectory>
  );
}
