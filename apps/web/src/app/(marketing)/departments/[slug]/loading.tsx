import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

export default function DepartmentLoading() {
  return (
    <PageSkeleton label="Loading department">
      <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col items-center gap-4 py-16")}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-12 w-64" />
      </div>
      <div className={cn(MARKETING_PAGE_SHELL, "space-y-6")}>
        <Skeleton className="h-10 w-80 max-w-full" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            <Skeleton key={index} className="aspect-[4/5]" />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}
