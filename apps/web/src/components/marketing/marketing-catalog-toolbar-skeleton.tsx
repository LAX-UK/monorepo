import { MARKETING_CATALOG_GUTTER } from "@/lib/marketing/chrome";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  showDesktopFilters?: boolean;
  /** Desktop-only sort chip-strip placeholder (e.g. artists directory). */
  showDesktopSort?: boolean;
  showActiveChips?: boolean;
  /** Second-row trailing controls placeholder (search toolbar mobile layout). */
  showMobileTrailing?: boolean;
  className?: string;
};

const pulse = "rounded";

/** Loading placeholder for sticky marketing catalogue toolbars (single-row mobile layout). */
export function MarketingCatalogToolbarSkeleton({
  showDesktopFilters = true,
  showDesktopSort = false,
  showActiveChips = false,
  showMobileTrailing = false,
  className,
}: Props) {
  return (
    <>
      <div
        className={cn(
          "-mx-4 border-b border-border-hairline bg-surface/85 py-1.5 md:-mx-6 md:py-2 lg:-mx-10",
          className,
        )}
      >
        <div
          className={cn(
            "mx-auto max-w-[var(--container-max,1440px)] py-1.5 md:py-2",
            MARKETING_CATALOG_GUTTER,
          )}
        >
          <div className="flex flex-col gap-2 lg:gap-0">
            <div className="flex h-11 min-h-11 items-center gap-2 md:gap-3">
              <Skeleton className={cn(pulse, "h-4 w-20 shrink-0")} />
              {showDesktopFilters ? (
                <div className="hidden min-w-0 flex-1 gap-2 lg:flex">
                  <Skeleton className={cn(pulse, "h-8 w-16 rounded-full")} />
                  <Skeleton className={cn(pulse, "h-8 w-20 rounded-full")} />
                  <Skeleton className={cn(pulse, "h-8 w-24 rounded-full")} />
                </div>
              ) : null}
              {showDesktopSort ? (
                <div className="hidden min-w-0 flex-1 items-center gap-2 lg:flex">
                  <Skeleton className={cn(pulse, "h-4 w-10 shrink-0")} />
                  <Skeleton className={cn(pulse, "h-8 w-20 rounded-full")} />
                  <Skeleton className={cn(pulse, "h-8 w-24 rounded-full")} />
                  <Skeleton className={cn(pulse, "h-8 w-20 rounded-full")} />
                </div>
              ) : null}
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <Skeleton className={cn(pulse, "h-10 w-24 shrink-0 lg:hidden")} />
                <Skeleton
                  className={cn(
                    pulse,
                    "h-10 w-28 shrink-0",
                    showMobileTrailing && "hidden lg:block",
                  )}
                />
              </div>
            </div>
            {showMobileTrailing ? (
              <div className="flex items-center justify-end gap-2 pt-1 lg:hidden">
                <Skeleton className={cn(pulse, "h-10 w-28 shrink-0")} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
      {showActiveChips ? (
        <div className={cn("mb-4 flex flex-wrap gap-2 md:mb-6", MARKETING_CATALOG_GUTTER)}>
          <Skeleton className={cn(pulse, "h-11 w-24 rounded-full")} />
          <Skeleton className={cn(pulse, "h-11 w-28 rounded-full")} />
        </div>
      ) : null}
    </>
  );
}
