import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { COLLECT_COPY } from "@/lib/collect/collect-copy";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { pageTitleClass } from "@auction/ui/lax/styles";

/** The booking page while its times are read: the title at once, then the panels. */
export default function CollectLoading() {
  return (
    <DashboardPage>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className={pageTitleClass}>{COLLECT_COPY.title}</h1>
          <Skeleton className="h-4 w-56" />
        </div>
        <PageSkeleton label="Loading collection times">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
            <Skeleton className="h-72 rounded-lax-card" />
            <Skeleton className="h-56 rounded-lax-card" />
          </div>
        </PageSkeleton>
      </div>
    </DashboardPage>
  );
}
