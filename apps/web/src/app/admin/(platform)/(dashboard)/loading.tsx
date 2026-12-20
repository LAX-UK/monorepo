"use client";

import { DataTable, MetricStrip, PageHeader, Section, Skeleton } from "@auction/staff-ui";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

const COLUMNS = ["Item", "Priority", "Area", "Owner", "Due"].map((header) => ({
  id: header.toLowerCase(),
  header,
  cell: () => null,
}));

/** Overview while it loads: the same blocks, in the same order, at their final size. */
export default function PersonalDashboardLoading() {
  return (
    <PageSkeleton label="Loading your overview">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          {/* The masthead date's height, so the page does not shift when the date arrives. */}
          <Skeleton className="h-4 w-36" />
          <PageHeader
            title="Overview"
            description="The work waiting on you, then the numbers and what changed."
          />
        </div>
        <Section title="Your work" bodyClassName="p-0">
          <DataTable
            label="Your work, loading"
            columns={COLUMNS}
            data={[]}
            getRowId={() => ""}
            loading
            embedded
          />
        </Section>
        <MetricStrip
          label="Your numbers, loading"
          period={<Skeleton className="h-3 w-40" />}
          items={[]}
          loading
          figureSize="display"
        />
      </div>
    </PageSkeleton>
  );
}
