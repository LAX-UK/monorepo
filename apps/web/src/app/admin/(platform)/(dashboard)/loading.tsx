"use client";

import { PageHeader, Skeleton } from "@auction/staff-ui";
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
        <div className="flex flex-col gap-1">
          {/* The masthead date's height, so the page does not shift when the date arrives. */}
          <Skeleton className="h-4 w-36" />
          <PageHeader
            title="Home"
            description="The house at a glance, then the work waiting on you."
          />
        </div>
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
