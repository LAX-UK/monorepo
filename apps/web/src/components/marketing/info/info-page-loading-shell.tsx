import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

const LINE_KEYS = ["a", "b", "c", "d", "e", "f"] as const;

/**
 * An information page while it loads, in `InfoPage`'s frame: the plain centred title (trail,
 * heading), then a block and a few lines of text. No rail, as the page itself has none.
 */
export function InfoPageLoadingShell({ label = "Loading page" }: { label?: string }) {
  return (
    <div className="bg-page-bg pt-[var(--header-height)] dark:bg-background">
      <PageSkeleton label={label}>
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-6 px-4 py-8 lg:min-h-[300px]">
          <Skeleton className="h-4 w-32 rounded-sm" />
          <Skeleton className="h-10 w-2/3 max-w-md rounded-sm lg:h-12" />
        </div>
        <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col gap-10 pb-12 lg:pb-20")}>
          <Skeleton className="h-64 w-full rounded-lg" />
          <div className="max-w-[65ch] space-y-4">
            {LINE_KEYS.map((key) => (
              <Skeleton key={key} className="h-5 w-full rounded-sm" />
            ))}
          </div>
        </div>
      </PageSkeleton>
    </div>
  );
}
