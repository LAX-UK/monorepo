"use client";

import {
  DEPARTMENT_SORTS,
  DEPARTMENT_STATUS_VIEWS,
  type DepartmentListing,
  type DepartmentStatusView,
  departmentListingHref,
  withListing,
} from "@/lib/departments/department-listing";
import { FilterRow } from "@auction/ui/components/filter-row";
import { SegmentedLinks } from "@auction/ui/lax/tab-nav";
import Link from "next/link";

type Props = {
  /** The department page's path: `/departments/paintings`. */
  path: string;
  listing: DepartmentListing;
  /** How many lots each view holds; null leaves the count off. */
  counts: Record<DepartmentStatusView, number | null>;
};

/**
 * The kit filter row over a department's lots: the view as a segmented control with counts, the
 * pill filters (closing within 24 hours, on sale only) and the sort. Every choice is a link, so
 * the page is the same for everyone and a filtered view can be shared.
 */
export function DepartmentFilterRow({ path, listing, counts }: Props) {
  const href = (change: Parameters<typeof withListing>[1]) =>
    departmentListingHref(path, withListing(listing, change));
  const sorts = DEPARTMENT_SORTS[listing.view];

  const chips = [
    ...(listing.view === "on-sale"
      ? [
          {
            id: "ending",
            label: "Closing in 24 hours",
            href: href({ endingSoon: !listing.endingSoon }),
            active: listing.endingSoon,
          },
        ]
      : []),
    ...sorts.map((sort) => ({
      id: sort.value,
      label: sort.label,
      href: href({ sort: sort.value }),
      active: sort.value === listing.sort,
    })),
  ];

  return (
    <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between">
      <SegmentedLinks
        label="Lots"
        Link={Link}
        activeId={listing.view}
        items={DEPARTMENT_STATUS_VIEWS.map((view) => {
          const count = counts[view.id];
          return {
            id: view.id,
            label: view.label,
            href: href({ view: view.id }),
            ...(count === null ? {} : { count, countLabel: "lots" }),
          };
        })}
      />
      {/* One group of kit chips: the filter pill, then the sort. Chips never shrink, clip or
          wrap inside the group (it scrolls on a phone); the group drops under the segmented
          control as a whole when the row is narrow. */}
      <FilterRow
        mode="link"
        label="Filter and sort"
        className="sm:shrink-0 sm:justify-end sm:[&_[data-scroll-row]]:flex-nowrap sm:[&_[data-scroll-row]]:[mask-image:none] sm:[&_[data-scroll-row]]:max-w-none"
        items={chips}
        renderLink={(props) => <Link {...props} />}
      />
    </div>
  );
}
