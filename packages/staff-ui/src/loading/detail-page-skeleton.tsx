import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "../lib/cn.js";

/**
 * The body of a record page while it loads: the summary card (optional) and the main column of
 * section cards beside a rail. A routed tab's `loading` file renders it inside the record frame.
 *
 * The same markup as `DetailPageSkeleton` in `templates/detail-page.tsx`, which is a client module: a
 * route's loading file takes this one, from the `@auction/staff-ui/server` entry, so it adds no client script to the route.
 * `detail-page-skeleton.test.tsx` renders both and fails when they differ. `railWidth` and `busy` are the
 * additions: the client skeleton has no use for them, and changing a client module moves the Bid routes.
 */
export function DetailPageSkeleton({
  withRail = true,
  withSummary = false,
  railWidth = "fluid",
  busy = true,
}: {
  withRail?: boolean;
  withSummary?: boolean;
  /**
   * The rail's width, as the page sets it: a third of the row ("fluid", `DetailPage`'s own, 2fr /
   * 1fr) or a fixed 360px beside a flexible column, as the order and lead pages set it.
   */
  railWidth?: "fluid" | "360px";
  /**
   * Whether the skeleton marks itself `aria-busy`, as the client one does. A screen that wraps it
   * in its own busy element passes false, so the region is not busy twice.
   */
  busy?: boolean;
}) {
  const card = (rows: number) => (
    <div className="flex flex-col gap-3 rounded-staff-lg border border-staff-line bg-staff-surface p-4">
      <Skeleton className="h-4 w-32" />
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
        <Skeleton key={index} className="h-3 w-full" />
      ))}
    </div>
  );
  return (
    <div className="flex flex-col gap-6" {...(busy ? { "aria-busy": true } : {})}>
      {withSummary ? (
        <div className="grid grid-cols-1 gap-x-8 gap-y-3 rounded-staff-lg border border-staff-line bg-staff-surface p-4 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
            <Skeleton key={index} className="h-3 w-3/4" />
          ))}
        </div>
      ) : null}
      <div
        className={cn(
          "grid gap-6",
          withRail &&
            (railWidth === "360px"
              ? "xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start"
              : "xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start"),
        )}
      >
        <div className="flex flex-col gap-6">
          {card(4)}
          {card(3)}
        </div>
        {withRail ? card(5) : null}
      </div>
    </div>
  );
}
