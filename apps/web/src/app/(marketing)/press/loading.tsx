import { MarketingCatalogHubShell } from "@/components/marketing/marketing-catalog-hub-shell";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

const PRESS_LOADING_SKELETON_IDS = [
  "press-skeleton-a",
  "press-skeleton-b",
  "press-skeleton-c",
  "press-skeleton-d",
  "press-skeleton-e",
  "press-skeleton-f",
] as const;

const DAY_MEDIA_SKELETON_IDS = ["press-day-a", "press-day-b", "press-day-c"] as const;

export default function PressLoading() {
  return (
    <MarketingCatalogHubShell
      className="bg-page-bg"
      hero={
        <div
          className={cn(
            "space-y-4 border-b border-border-hairline py-8 md:py-12",
            MARKETING_PAGE_SHELL,
          )}
        >
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10 w-2/3 max-w-md" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <Skeleton className="h-4 w-64" />
        </div>
      }
    >
      <PageSkeleton label="Loading press centre">
        <div className="flex flex-col gap-12">
          <div className="flex flex-col gap-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-48" />
              <Skeleton className="h-4 w-72" />
            </div>
            <div className="border-b border-border-hairline pb-4">
              <Skeleton className="h-11" />
              <Skeleton className="mt-3 h-4 w-24" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {PRESS_LOADING_SKELETON_IDS.map((id) => (
                <Skeleton key={id} className="h-48 rounded-xl" />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div className="space-y-2">
              <Skeleton className="h-8 w-56" />
              <Skeleton className="h-4 w-full max-w-2xl" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {DAY_MEDIA_SKELETON_IDS.map((id) => (
                <Skeleton key={id} className="aspect-[16/10] rounded-xl" />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-full max-w-xl" />
            <Skeleton className="h-4 w-2/3 max-w-lg" />
          </div>
        </div>
      </PageSkeleton>
    </MarketingCatalogHubShell>
  );
}
