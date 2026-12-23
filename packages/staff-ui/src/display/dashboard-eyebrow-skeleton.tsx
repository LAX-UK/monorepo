import { DASHBOARD_EYEBROW_CLASS } from "@auction/ui/lax/dashboard-eyebrow";
import { cn } from "../lib/cn.js";
import { Skeleton } from "./states.js";

/**
 * The masthead date's placeholder while a page loads. It takes the date line's own type, so it is
 * exactly as tall as the date and the title does not move when the date arrives. The date is not
 * drawn here because a loading shell is not rendered per request, and a day frozen into it could
 * be wrong; the bar is as wide as a long date ("Wednesday 9 December").
 */
export function DashboardEyebrowSkeleton({ className }: { className?: string }) {
  return (
    <p aria-hidden className={cn(DASHBOARD_EYEBROW_CLASS, className)}>
      <Skeleton className="inline-block h-3 w-36 align-middle" />
    </p>
  );
}
