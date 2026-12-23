"use client";

import { WORKS_DESCRIPTION } from "@/lib/admin/works-copy";
import {
  DashboardEyebrowSkeleton,
  DataTable,
  MetricStrip,
  PageHeader,
  Section,
  Skeleton,
} from "@auction/staff-ui";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";

const COLUMNS = ["Item", "Priority", "Area", "Owner", "Due"].map((header) => ({
  id: header.toLowerCase(),
  header,
  cell: () => null,
}));

/** Works while it loads: the same blocks, in the same order, at their final size. */
export default function WorksLoading() {
  return (
    <PageSkeleton label="Loading Works">
      <div className="flex flex-col gap-6">
        {/* The header as the page draws it: the date's height, the title and description, then the
            primary action, a quick link and Customise, which stack under the title on a phone. */}
        <PageHeader
          eyebrow={<DashboardEyebrowSkeleton />}
          title="Works"
          description={WORKS_DESCRIPTION}
          primaryAction={<Skeleton className="h-lax-control-md w-28" />}
          secondaryActions={
            <>
              <Skeleton className="h-lax-control-md w-28" />
              <Skeleton className="h-lax-control-md w-24" />
            </>
          }
        />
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
