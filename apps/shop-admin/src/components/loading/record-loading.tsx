import { DetailPageSkeleton, PageHeader, Skeleton } from "@auction/staff-ui/server";

/**
 * A LAX Admin record page while it loads: the breadcrumb line and the title as quiet bars (the
 * record's name is not known yet, and no other page's name is shown), then the kit's summary card
 * and section cards, with the rail beside them when the page has one. It is `DetailPage`'s own
 * loading shape, from the kit's `server` entry so it adds no client script to the route.
 */
export function RecordLoading({
  withRail = true,
  withSummary = false,
}: {
  withRail?: boolean;
  withSummary?: boolean;
}) {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <output className="sr-only">Loading</output>
      <PageHeader
        renderHeading
        title={<Skeleton className="h-7 w-64 max-w-full" />}
        breadcrumbs={
          <div className="flex min-h-control-sm items-center">
            <Skeleton className="h-3 w-40" />
          </div>
        }
      />
      <DetailPageSkeleton withRail={withRail} withSummary={withSummary} />
    </div>
  );
}
