import { MARKETING_CATALOG_LIST_SHELL } from "@/lib/marketing/chrome";
import type { CatalogLayoutView } from "@/lib/preferences/view-cookie";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { cn } from "@auction/ui/lib/utils";

/** Keeps the previous `rounded` default; the one grey comes from the lax `Skeleton`. */
const block = "rounded";

type Props = {
  view: CatalogLayoutView;
  count?: number;
  className?: string;
  /** Override the grid container classes (e.g. artist `lg:grid-cols-3`). */
  gridClassName?: string;
  /** Override the list-row thumb (e.g. circular `size-12` for artists). */
  listThumbClassName?: string;
  /** Override the card-view media aspect (e.g. a different ratio for artists). */
  cardAspectClassName?: string;
};

/** Placeholder list bodies for marketing routes — matches grid / card / list chrome. */
export function MarketingListSkeleton({
  view,
  count = 9,
  className,
  gridClassName,
  listThumbClassName = "size-20 rounded-lg sm:size-24",
  cardAspectClassName = "aspect-[4/3]",
}: Props) {
  const keys = Array.from({ length: count }, (_, i) => `sk-${i}`);

  if (view === "list") {
    return (
      <div className={cn(MARKETING_CATALOG_LIST_SHELL, className)}>
        <ul className="m-0 list-none divide-y divide-outline-variant/15 p-0 sm:rounded-xl">
          {keys.map((k) => (
            <li key={k} className="flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
              <Skeleton className={cn(block, "shrink-0", listThumbClassName)} />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className={cn(block, "h-5 w-3/4")} />
                <Skeleton className={cn(block, "h-3 w-full max-w-md")} />
                <Skeleton className={cn(block, "mt-2 h-3 w-24")} />
              </div>
              <Skeleton className={cn(block, "h-8 w-20 shrink-0 self-center")} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (view === "card") {
    const cardKeys = keys.slice(0, Math.min(6, count));
    return (
      <ul className={cn("mx-auto flex max-w-2xl list-none flex-col gap-10 p-0", className)}>
        {cardKeys.map((k) => (
          <li key={k} className="space-y-3">
            <Skeleton className={cn(block, "w-full rounded-xl", cardAspectClassName)} />
            <Skeleton className={cn(block, "h-6 w-full max-w-lg")} />
            <Skeleton className={cn(block, "h-4 w-1/2 max-w-xs")} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul
      className={cn(
        "m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 md:gap-8 lg:grid-cols-3",
        gridClassName,
        className,
      )}
    >
      {keys.map((k) => (
        <li key={k} className="space-y-3">
          <Skeleton className={cn(block, "aspect-[4/5] w-full rounded-lg")} />
          <Skeleton className={cn(block, "h-5 w-full max-w-sm")} />
          <Skeleton className={cn(block, "h-3 w-1/3 max-w-[8rem]")} />
        </li>
      ))}
    </ul>
  );
}
