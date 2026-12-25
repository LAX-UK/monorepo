import { DepartmentBreadcrumb } from "@/components/marketing/department/department-breadcrumb";
import { DepartmentFilterRow } from "@/components/marketing/department/department-filter-row";
import { DepartmentLots } from "@/components/marketing/department/department-lots";
import { DepartmentPageTitle } from "@/components/marketing/department/department-page-title";
import { DepartmentRecentlySold } from "@/components/marketing/department/department-recently-sold";
import { DepartmentSellBand } from "@/components/marketing/department/department-sell-band";
import { SITE_SEO_NAME } from "@/lib/brand";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { getServerWatchedLotIdSet } from "@/lib/data/http/watchlist.server";
import { departmentCover } from "@/lib/departments/department-cover";
import { isFilteredListing, parseDepartmentListing } from "@/lib/departments/department-listing";
import {
  browsableDepartment,
  departmentNoun,
  departmentPagePath,
  departmentSellHref,
} from "@/lib/departments/department-pages";
import { loadDepartmentPage, recentlySoldRow } from "@/lib/departments/load-department-page";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { resolveViewerParticipation } from "@/lib/presenters/viewer-participation";
import { metadataForListing } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { buildLotMediaTreatmentIndex, departmentBySlug } from "@auction/domain";
import { AFTER_PICTURE_TITLE, afterTitleSpace } from "@auction/marketing-ui/page-title/title-look";
import { cn } from "@auction/ui/lib/utils";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

type PageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const department = browsableDepartment(slug);
  if (!department) return {};
  const listing = parseDepartmentListing(await searchParams);
  const noun = departmentNoun(department.label);
  return metadataForListing({
    title: `${department.label} auctions`,
    description: `Browse ${noun} lots open for bidding, coming up and recently sold at ${SITE_SEO_NAME}.`,
    path: departmentPagePath(slug),
    noIndex: isFilteredListing(listing),
  });
}

export default async function DepartmentPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const department = browsableDepartment(slug);
  if (!department) notFound();

  const listing = parseDepartmentListing(await searchParams);
  const [data, session, watched] = await Promise.all([
    loadDepartmentPage(slug, listing),
    getServerSessionUser(),
    getServerWatchedLotIdSet(),
  ]);
  if (!data) notFound();

  const path = departmentPagePath(slug);
  const noun = departmentNoun(department.label);
  const sold = recentlySoldRow(data.sold);
  const cover = departmentCover({
    slug,
    heroImageKey: data.category.heroImageKey ?? null,
    soldLots: data.sold,
  });
  const lots = data.listing.ok ? data.listing.lots : [];
  const treatments = buildLotMediaTreatmentIndex([data.category]);
  const description = data.category.description?.trim() || null;

  return (
    <>
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdScript(
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: department.label, path },
          ]),
        )}
      </script>
      <DepartmentPageTitle
        title={department.label}
        subtitle={description}
        breadcrumb={<DepartmentBreadcrumb department={department.label} />}
        cover={cover}
      />
      <div
        className={cn(
          MARKETING_PAGE_SHELL,
          "flex flex-col gap-6",
          afterTitleSpace(cover.look === "plain" ? "none" : "picture", AFTER_PICTURE_TITLE),
        )}
      >
        <DepartmentFilterRow path={path} listing={listing} counts={data.counts} />
        <DepartmentLots
          path={path}
          department={department.label}
          noun={noun}
          categoryId={data.category.id}
          listing={listing}
          lots={lots}
          hasNext={data.listing.ok && data.listing.hasNext}
          total={data.counts[listing.view]}
          loadFailed={!data.listing.ok}
          treatments={treatments}
          viewer={{
            currentUserId: session?.id ?? null,
            isAuthenticated: Boolean(session),
            canParticipate: resolveViewerParticipation(session).canParticipateAsBuyer,
            watchedLotIds: Array.from(watched),
          }}
        />
      </div>
      <DepartmentRecentlySold
        works={sold}
        categoryId={data.category.id}
        department={department.label}
        displayStyle={departmentBySlug(slug)?.displayStyle ?? "wall"}
        allHref={`/results?view=lots&categoryId=${encodeURIComponent(data.category.id)}`}
      />
      <DepartmentSellBand
        noun={noun}
        sellHref={departmentSellHref(slug)}
        imageKey={sold[0]?.images[0] ?? null}
      />
    </>
  );
}
