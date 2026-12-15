import { MarketingListSkeleton } from "@/components/marketing/marketing-list-skeleton";
import { MARKETING_CATALOG_PT, MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

/** The shell shown while a marketing page without a skeleton of its own loads. */
export function MarketingRouteLoading({ label = "Loading page" }: { label?: string }) {
  return (
    <div
      className={cn(
        "bg-page-bg pb-[var(--page-bottom-padding)] dark:bg-background",
        MARKETING_CATALOG_PT,
        MARKETING_PAGE_SHELL,
      )}
    >
      <PageSkeleton label={label}>
        <div className="space-y-10">
          <Skeleton className="aspect-[16/9] w-full rounded-lg" />
          <div className="space-y-3">
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-4 w-full max-w-2xl" />
          </div>
          <MarketingListSkeleton view="grid" />
        </div>
      </PageSkeleton>
    </div>
  );
}
