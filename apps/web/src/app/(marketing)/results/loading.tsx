import { MarketingCatalogHubShell } from "@/components/marketing/marketing-catalog-hub-shell";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

export default function ResultsLoading() {
  return (
    <MarketingCatalogHubShell
      hero={
        <div className="space-y-4">
          <Skeleton className="h-14 w-2/3 max-w-md" />
          <Skeleton className="h-4 w-48" />
        </div>
      }
    >
      {/* Tall enough to fill a screen, so the footer is below the fold when the rows arrive and
          does not jump (a real row is about 350px on a phone). */}
      <PageSkeleton label="Loading results">
        <ul className="flex min-h-[100svh] flex-col gap-4">
          {[0, 1, 2].map((key) => (
            <li
              key={key}
              className="h-[22rem] rounded-lax-card border border-lax-line bg-lax-surface p-4 md:h-40"
            >
              <Skeleton className="size-full rounded-lax-card" />
            </li>
          ))}
        </ul>
      </PageSkeleton>
    </MarketingCatalogHubShell>
  );
}
