import { MarketingDetailShell } from "@/components/marketing/marketing-detail-shell";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

export default function ArtistLoading() {
  return (
    <MarketingDetailShell
      wayfinding={
        <div className="space-y-3 pt-4 md:pt-6">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
      }
    >
      <PageSkeleton label="Loading artist">
        <div className="space-y-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-[5fr_7fr]">
            <Skeleton className="aspect-[4/5] w-full" />
            <div className="space-y-4">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-16 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-32 w-full" />
            </div>
          </div>
          <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {(["a", "b", "c"] as const).map((k) => (
              <li key={k} className="space-y-3">
                <Skeleton className="aspect-[4/5]" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/3" />
              </li>
            ))}
          </ul>
        </div>
      </PageSkeleton>
    </MarketingDetailShell>
  );
}
