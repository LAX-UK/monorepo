import { Skeleton } from "@auction/ui/lax/skeleton";

/**
 * The masthead date's placeholder while a page loads: the date line's own height (16px), so the
 * title does not move when the date arrives. The date is not drawn here because a loading shell
 * is not rendered per request, and a day frozen into it could be wrong.
 */
export function DashboardEyebrowSkeleton() {
  return (
    <div className="flex h-4 items-center">
      <Skeleton className="h-3 w-36" />
    </div>
  );
}
