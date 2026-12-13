import { CARD, CARD_PADDING, LIST_ROW } from "@/components/account-ui";
import { cn } from "@auction/ui";
import { Skeleton } from "@auction/ui/lax/skeleton";

/*
 * The pieces a loading screen is drawn from, each at the size of the real part (the header, a
 * section title, a row of a list card) so nothing moves when the page arrives. They are bars only:
 * the screen that holds them, `PageSkeleton`, is the one status that tells assistive technology
 * the page is loading, so none of these announce anything.
 */

/** Placeholder keys: the bars have no identity, so a fixed list of names stands in for an index. */
const KEYS = ["a", "b", "c", "d", "e", "f"] as const;

function keys(count: number): readonly string[] {
  return KEYS.slice(0, Math.min(count, KEYS.length));
}

/** The page header: the h1 (36px, 40px from `sm`) and the line under it. */
export function HeaderSkeleton() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-9 w-56 max-w-full sm:h-10" />
      <Skeleton className="h-5 w-full max-w-prose" />
    </div>
  );
}

/** One row of a list card: a title and a line under it, and a value or a control on the right. */
function RowSkeleton({ control }: { control: boolean }) {
  return (
    <div className={cn(LIST_ROW, "sm:flex-nowrap")}>
      <div className="flex min-w-0 flex-1 basis-28 flex-col gap-2">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
      {control ? <Skeleton className="h-11 w-24 shrink-0 rounded-lax-control" /> : null}
    </div>
  );
}

/** A card of rows separated by hairlines, as `ListCard` draws them. */
export function ListCardSkeleton({
  rows = 3,
  control = false,
}: {
  rows?: number;
  /** Each row ends in a button (a list you act on) rather than a value. */
  control?: boolean;
}) {
  return (
    <div className={cn(CARD, "divide-y divide-border-hairline overflow-hidden")}>
      {keys(rows).map((key) => (
        <RowSkeleton key={key} control={control} />
      ))}
    </div>
  );
}

/** A section: its h2, a line under it and the content, 16px apart as `AccountSection` sets them. */
export function SectionSkeleton({
  children,
  description = true,
}: {
  children: React.ReactNode;
  description?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-40" />
        {description ? <Skeleton className="h-4 w-3/5" /> : null}
      </div>
      {children}
    </div>
  );
}

/** A card with a paragraph and a button: a prompt, a form, a single action. */
export function PanelSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className={cn(CARD, CARD_PADDING, "flex flex-col gap-3")}>
      <Skeleton className="h-5 w-48" />
      {keys(lines).map((key, index) => (
        <Skeleton key={key} className={cn("h-4", index === lines - 1 ? "w-2/3" : "w-full")} />
      ))}
      <Skeleton className="mt-2 h-11 w-36 rounded-lax-control" />
    </div>
  );
}

/**
 * A card of the work page: a title and a few lines of facts, no button (the real records only
 * read), 16px apart as the `Section` there sets them.
 */
export function RecordCardSkeleton({ lines = 2 }: { lines?: number }) {
  return (
    <div className={cn(CARD, CARD_PADDING, "flex flex-col gap-4")}>
      <Skeleton className="h-6 w-48" />
      <div className="flex flex-col gap-2">
        {keys(lines).map((key, index) => (
          <Skeleton key={key} className={cn("h-4", index === lines - 1 ? "w-2/3" : "w-full")} />
        ))}
      </div>
    </div>
  );
}

/**
 * The application's card, as `SellingApplication` draws it: the reference and the status, the
 * three stages on a line, what happens next and the one action, 24px apart.
 */
export function StagesCardSkeleton() {
  return (
    <div className={cn(CARD, CARD_PADDING, "flex flex-col gap-6")}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-0.5">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-6 w-32" />
        </div>
        <Skeleton className="h-6 w-24 rounded-full" />
      </div>
      <div className="grid grid-cols-3">
        {keys(3).map((key) => (
          <div key={key} className="flex flex-col gap-2 pr-2">
            <Skeleton className="size-3 rounded-full" />
            <Skeleton className="h-5 w-16" />
          </div>
        ))}
      </div>
      <Skeleton className="h-6 w-full max-w-[60ch]" />
      <Skeleton className="h-11 w-36 rounded-lax-control" />
    </div>
  );
}

/** A row of figures in one card: four on a wide screen, two across on a phone. */
export function StatsSkeleton() {
  return (
    <div className={cn(CARD, CARD_PADDING, "grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4")}>
      {keys(4).map((key) => (
        <div key={key} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-24" />
        </div>
      ))}
    </div>
  );
}
