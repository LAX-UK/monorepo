import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

/** Thin skeleton for organisation onboarding wizard shell. */
export function OrgOnboardingLoadingSkeleton() {
  return (
    <PageSkeleton
      label="Loading onboarding"
      className="container mx-auto max-w-3xl space-y-6 px-4 py-10"
    >
      <div className="space-y-6">
        <Skeleton className="h-4 w-full max-w-md" />
        <div className="space-y-3 rounded-lg border border-border-hairline p-6">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      </div>
    </PageSkeleton>
  );
}
