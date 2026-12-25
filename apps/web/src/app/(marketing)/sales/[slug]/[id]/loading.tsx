import { MarketingCatalogToolbarSkeleton } from "@/components/marketing/marketing-catalog-toolbar-skeleton";
import { MarketingDetailShell } from "@/components/marketing/marketing-detail-shell";
import { MarketingListSkeleton } from "@/components/marketing/marketing-list-skeleton";
import { MARKETING_PAGE_SHELL, SALE_ANCHOR_STICKY_CLASS } from "@/lib/marketing/chrome";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

/** Session-free like the page it stands in for (CO-7): the default grid, not a saved preference. */
export default function SaleroomCatalogLoading() {
  const view = "grid" as const;

  return (
    <MarketingDetailShell
      className="lg:pb-24"
      wrapChildren={false}
      leadingChrome={<Skeleton className="h-12 w-full lg:hidden" />}
      hero={
        <header className={MARKETING_PAGE_SHELL}>
          <div className="flex flex-col gap-6 pb-10 pt-6 md:gap-8 md:pb-14 md:pt-8">
            <Skeleton className="h-4 w-3/4 max-w-md" />
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-10 w-full max-w-2xl" />
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start lg:gap-10">
              <Skeleton className="aspect-video w-full" />
              <div className="flex flex-col gap-6">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-12 w-2/3" />
                <Skeleton className="h-10 w-40 self-end" />
              </div>
            </div>
          </div>
        </header>
      }
    >
      <div
        className={cn(SALE_ANCHOR_STICKY_CLASS, "border-b border-outline-variant/30 bg-page-bg/90")}
        aria-hidden
      >
        <div className="mx-auto flex max-w-[var(--container-max,1440px)] gap-4 px-4 py-3 md:px-6 lg:px-10">
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-20" />
        </div>
      </div>

      <section className={cn(MARKETING_PAGE_SHELL, "pt-[var(--section-spacing-tight)]")}>
        <PageSkeleton label="Loading sale catalogue">
          <Skeleton className="mb-4 h-8 w-24" />
          <MarketingCatalogToolbarSkeleton showActiveChips />
          <div className="mt-8">
            <MarketingListSkeleton
              view={view}
              count={8}
              cardAspectClassName="aspect-[4/5]"
              className="gap-7 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            />
          </div>
        </PageSkeleton>
      </section>
    </MarketingDetailShell>
  );
}
