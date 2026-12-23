"use client";

import { DashboardEyebrowSkeleton, PageHeader, Skeleton } from "@auction/staff-ui";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

/**
 * Home while the page itself resolves: the header, then the band and the first row of cards at
 * the size they become. Which blocks a person gets is only known once the page runs, so this is
 * the common shape; each block then streams in with its own, exact skeleton.
 */
export default function HomeLoading() {
  return (
    <PageSkeleton label="Loading Home">
      <div className="flex flex-col gap-6">
        {/* The header as Home draws it: the date, the title, and the one primary action, which
            stacks under the title on a phone. Home has no description line, so none is held. */}
        <PageHeader
          eyebrow={<DashboardEyebrowSkeleton />}
          title="Home"
          primaryAction={<Skeleton className="h-lax-control-md w-28" />}
        />
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-64 max-w-full" />
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((tile) => (
              <Skeleton key={tile} className="h-28 w-full rounded-staff-md max-sm:h-[104px]" />
            ))}
          </div>
        </section>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-60 w-full rounded-staff-md" />
          <Skeleton className="h-60 w-full rounded-staff-md" />
        </div>
      </div>
    </PageSkeleton>
  );
}
