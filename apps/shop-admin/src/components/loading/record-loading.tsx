import { DetailPageSkeleton, PageHeader, Skeleton } from "@auction/staff-ui/server";

/**
 * A LAX Admin record page while it loads, the `Suspense` fallback of its page: the breadcrumb line and the title as quiet bars (the
 * record's name is not known yet, and no other page's name is shown), then the kit's summary card
 * and section cards, with the rail beside them when the page has one. It is `DetailPage`'s own
 * loading shape, from the kit's `server` entry so it adds no client script to the route.
 */
export function RecordLoading({
  withRail = true,
  withSummary = false,
  railWidth = "fluid",
}: {
  withRail?: boolean;
  withSummary?: boolean;
  /** "360px" for the order and lead pages, which set a fixed rail; a third of the row otherwise. */
  railWidth?: "fluid" | "360px";
}) {
  // The busy state is on the body below (`DetailPageSkeleton`), the one region; the title and
  // breadcrumb bars above it are announced by the one polite "Loading" output.
  return (
    <div className="flex flex-col gap-6">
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
      <DetailPageSkeleton withRail={withRail} withSummary={withSummary} railWidth={railWidth} />
    </div>
  );
}
