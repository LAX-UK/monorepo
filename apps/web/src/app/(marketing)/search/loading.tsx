import { MarketingCatalogHubShell } from "@/components/marketing/marketing-catalog-hub-shell";
import { MarketingCatalogToolbarSkeleton } from "@/components/marketing/marketing-catalog-toolbar-skeleton";
import { MarketingListSkeleton } from "@/components/marketing/marketing-list-skeleton";
import { MARKETING_PAGE_INNER } from "@/lib/marketing/chrome";
import { readSkeletonView } from "@/lib/preferences/skeleton-view.server";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

export default async function SearchLoading() {
  const view = await readSkeletonView("search", "grid");

  return (
    <MarketingCatalogHubShell
      hero={
        <header className={cn(MARKETING_PAGE_INNER, "flex flex-col gap-4 pb-6 pt-0 md:pb-8")}>
          <div className="space-y-3">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-4 w-full max-w-md" />
            <Skeleton className="h-3 w-32" />
          </div>
        </header>
      }
      toolbar={
        <div className="mb-6 hidden lg:block">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="mt-2 h-11 border-b-2 border-border-hairline" />
        </div>
      }
    >
      <PageSkeleton label="Loading search">
        <MarketingCatalogToolbarSkeleton />
        <div className="mt-8">
          <MarketingListSkeleton view={view} cardAspectClassName="aspect-[4/5]" />
        </div>
      </PageSkeleton>
    </MarketingCatalogHubShell>
  );
}
