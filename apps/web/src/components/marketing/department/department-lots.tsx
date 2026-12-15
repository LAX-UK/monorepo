import { ViewItemListTracker } from "@/components/analytics/view-item-list-tracker";
import { CatalogLotViewClient } from "@/components/marketing/catalog-lot-view-client";
import { SearchPaginationBar } from "@/components/marketing/search-pagination-bar";
import {
  DEPARTMENT_PAGE_SIZE,
  type DepartmentListing,
  departmentListingHref,
  withListing,
} from "@/lib/departments/department-listing";
import { toCatalogLotVMs } from "@/lib/lot/to-catalog-lot-vm";
import { calendarSalesHref } from "@/lib/marketing/sales-calendar-params";
import type { LotMediaTreatmentIndex } from "@auction/domain";
import type { Lot } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { EmptyState } from "@auction/ui/lax/empty-state";
import Link from "next/link";

export type DepartmentViewer = {
  currentUserId: string | null;
  isAuthenticated: boolean;
  canParticipate: boolean;
  watchedLotIds: string[];
};

type Props = {
  path: string;
  /** "Watches & clocks". */
  department: string;
  /** Lower case, for running text: "watches and clocks". */
  noun: string;
  categoryId: string;
  listing: DepartmentListing;
  lots: readonly Lot[];
  hasNext: boolean;
  /** The total in the chosen view, when known. */
  total: number | null;
  loadFailed: boolean;
  treatments: LotMediaTreatmentIndex;
  viewer: DepartmentViewer;
};

function Frame({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-border-hairline bg-surface">{children}</div>;
}

/** Why a department has nothing to list, in the words that tell a visitor what to do next. */
function EmptyDepartment({ path, noun, listing }: Pick<Props, "path" | "noun" | "listing">) {
  const filtered = listing.endingSoon;
  if (filtered) {
    return (
      <Frame>
        <EmptyState
          illustration="search"
          headingLevel="h2"
          title="No lots match these filters"
          description="Try fewer filters to see everything on sale."
          actions={
            <ButtonLink
              Link={Link}
              variant="primary"
              href={departmentListingHref(path, withListing(listing, { endingSoon: false }))}
            >
              Clear filters
            </ButtonLink>
          }
        />
      </Frame>
    );
  }
  const copy = {
    "on-sale": {
      title: `Nothing is on sale in ${noun} right now`,
      description: "Lots appear here as soon as a sale opens. Upcoming auctions show what is next.",
    },
    upcoming: {
      title: `No ${noun} are coming up yet`,
      description: "Upcoming auctions show what is next.",
    },
    past: {
      title: `No past lots in ${noun} yet`,
      description: "Results appear here once a sale has closed.",
    },
  }[listing.view];
  return (
    <Frame>
      <EmptyState
        illustration="frame"
        headingLevel="h2"
        title={copy.title}
        description={copy.description}
        actions={
          <ButtonLink Link={Link} variant="primary" href={calendarSalesHref({ tab: "upcoming" })}>
            See upcoming auctions
          </ButtonLink>
        }
      />
    </Frame>
  );
}

/** The department's lots for the chosen view, with the page links, or why there are none. */
export function DepartmentLots({
  path,
  department,
  noun,
  categoryId,
  listing,
  lots,
  hasNext,
  total,
  loadFailed,
  treatments,
  viewer,
}: Props) {
  if (loadFailed) {
    return (
      <Frame>
        <EmptyState
          illustration="askew"
          variant="error"
          headingLevel="h2"
          title="Could not load lots"
          description="We couldn’t load lots right now. Please try again shortly."
          actions={
            <ButtonLink Link={Link} variant="primary" href={departmentListingHref(path, listing)}>
              Try again
            </ButtonLink>
          }
        />
      </Frame>
    );
  }
  if (lots.length === 0) return <EmptyDepartment path={path} noun={noun} listing={listing} />;

  const pageHref = (offset: number) => departmentListingHref(path, { ...listing, offset });
  return (
    <>
      <ViewItemListTracker
        listId={`department:${categoryId}:${listing.view}`}
        listName={`${department}: ${listing.view}`}
        itemIds={lots.map((lot) => lot.id)}
      />
      <CatalogLotViewClient
        initialView="grid"
        lots={toCatalogLotVMs([...lots])}
        currentUserId={viewer.currentUserId}
        isAuthenticated={viewer.isAuthenticated}
        watchedLotIds={viewer.watchedLotIds}
        loginNextPath={departmentListingHref(path, listing)}
        canParticipate={viewer.canParticipate}
        treatments={treatments}
      />
      <SearchPaginationBar
        offset={listing.offset}
        pageSize={DEPARTMENT_PAGE_SIZE}
        resultCount={lots.length}
        hasNext={hasNext}
        hasPrev={listing.offset > 0}
        prevHref={pageHref(Math.max(0, listing.offset - DEPARTMENT_PAGE_SIZE))}
        nextHref={pageHref(listing.offset + DEPARTMENT_PAGE_SIZE)}
        totalCount={listing.endingSoon ? null : total}
        getPageHref={(page) => pageHref((page - 1) * DEPARTMENT_PAGE_SIZE)}
      />
    </>
  );
}
