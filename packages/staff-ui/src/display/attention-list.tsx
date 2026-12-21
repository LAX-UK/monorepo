import { type LinkComponent, Skeleton } from "@auction/ui/lax";
import { formatCount } from "@auction/ui/lax/helpers";
import { ChevronRight, CircleCheck, TriangleAlert } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import type { StaffStatusTone } from "../tokens.js";
import { HomePieceError, type HomePieceState } from "./home-piece-states.js";

export type AttentionItem = {
  id: string;
  /** What is waiting, without the number: "orders paid over 48 hours ago, not packed". */
  label: string;
  /** How many; a queue with nothing in it is not shown. */
  count: number;
  /** The list filtered to exactly these records. */
  href: string;
  /** How long the oldest has waited: "oldest 2 days". */
  oldest?: string;
  /** `warning` or `danger` for queues past their target; neutral otherwise. */
  tone?: Extract<StaffStatusTone, "neutral" | "warning" | "danger">;
  /**
   * Keep the item at a count of 0, for figures where nothing left is the problem (an open
   * edition with no prints on sale), not a cleared queue.
   */
  keepWhenZero?: boolean;
  /**
   * What the count chip says when the count could not be read: "—". The row stays, so the queue
   * is not mistaken for a cleared one, and the number is never a 0 that was not counted.
   */
  unavailable?: boolean;
  /** Past a legal date: the row carries a warning icon, read as "Past its legal date". */
  legal?: boolean;
};

/** A closing line under the list: how many there are in all, and where to see them. */
export type AttentionFooter = {
  /** What the list leaves out, in words: "All 50 in Works". */
  summary: string;
  /** The action's name: "Open Works". */
  actionLabel: string;
  href: string;
};

/** A row's height, and the footer's: a 44px target. */
const ROW_PX = 44;

/** How many rows a skeleton, and a failure, are as tall as: what a typical list is. */
export const ATTENTION_PLACEHOLDER_ROWS = 5;

/**
 * The height of a list body of `rows` rows and a closing line, with the 1px rules between them.
 * Loading and failed bodies take it, so the card does not change size when its data arrives.
 */
export function listBodyHeight(rows: number, footer = true): number {
  const lines = rows + (footer ? 1 : 0);
  return lines * ROW_PX + lines - 1;
}

/** The closing line under a list: how many there are in all, and where to see them. */
export function ListFooter({ footer, Link }: { footer: AttentionFooter; Link: LinkComponent }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-staff-line-subtle px-4 py-2 text-staff-sm">
      <span className="min-w-0 text-staff-muted">{footer.summary}</span>
      <Link
        href={footer.href}
        className="staff-focus -mx-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-staff-xs px-2 font-medium text-staff-fg hover:underline"
      >
        {footer.actionLabel}
        <ChevronRight aria-hidden className="size-4 text-staff-subtle" />
      </Link>
    </div>
  );
}

/** The card header every state shares: the title and, under it, whose queues these are. */
export function ListHeader({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="border-b border-staff-line-subtle px-4 py-3">
      <h2 className="font-staff text-staff-md font-semibold text-staff-fg">{title}</h2>
      {description ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-staff-xs text-staff-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}

const countTone = {
  neutral: "bg-staff-neutral-bg text-staff-neutral-fg",
  warning: "bg-staff-warning-bg text-staff-warning-fg",
  danger: "bg-staff-danger-bg text-staff-danger-fg",
} as const;

/**
 * The top of an Overview page: the queues that need someone, most urgent first, each a link to
 * the list filtered to exactly that count. Empty queues drop out; when every queue is clear the
 * card says so instead of showing zeros.
 */
export function AttentionList({
  items,
  Link,
  title = "Needs attention",
  description,
  allClear = "Nothing needs you right now.",
  footer,
  state = "ready",
  retry,
  listName,
  listHref,
  placeholderRows = ATTENTION_PLACEHOLDER_ROWS,
  className,
}: {
  items: readonly AttentionItem[];
  Link: LinkComponent;
  title?: string;
  /** A line under the title: whose queues these are. */
  description?: React.ReactNode;
  allClear?: React.ReactNode;
  /** Optional closing line for a list that shows only its top rows; existing lists leave it out. */
  footer?: AttentionFooter;
  /** Loading draws placeholder rows and a closing line; error says so at the same height. */
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  /** What the error says to open instead: "Works". */
  listName?: string;
  listHref?: string;
  /** The rows the loading and error bodies are as tall as. */
  placeholderRows?: number;
  className?: string;
}) {
  const frameClass = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  const header = <ListHeader title={title} description={description} />;
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frameClass}>
        {header}
        <ul aria-hidden className="divide-y divide-staff-line-subtle">
          {Array.from({ length: placeholderRows }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
            <li key={index} className="flex min-h-11 items-center gap-3 px-4 py-2.5">
              <Skeleton className="h-6 w-8 shrink-0" />
              <Skeleton className="h-4 w-56 max-w-full" />
            </li>
          ))}
          <li className="flex min-h-11 items-center px-4 py-2">
            <Skeleton className="h-4 w-24" />
          </li>
        </ul>
      </section>
    );
  }
  if (state === "error") {
    return (
      <section aria-label={title} className={frameClass}>
        {header}
        <HomePieceError
          title={title}
          {...(listName ? { listName } : {})}
          {...(listHref ? { listHref } : {})}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightStyle={{ minHeight: listBodyHeight(placeholderRows) }}
        />
      </section>
    );
  }
  const waiting = items.filter((item) => item.count > 0 || item.keepWhenZero || item.unavailable);
  return (
    <section aria-label={title} className={frameClass}>
      {header}
      {waiting.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-4 text-staff-sm text-staff-muted">
          <CircleCheck aria-hidden className="size-4 text-staff-success-dot" />
          {allClear}
        </p>
      ) : (
        <ul className="divide-y divide-staff-line-subtle">
          {waiting.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                className="staff-focus-inset group flex min-h-11 items-center gap-3 px-4 py-2.5 text-staff-sm transition-colors hover:staff-overlay-hover"
              >
                <span
                  className={cn(
                    "inline-flex h-6 min-w-8 shrink-0 items-center justify-center rounded-staff-xs px-1.5 font-medium tabular-nums",
                    countTone[item.tone ?? "neutral"],
                  )}
                >
                  {item.unavailable ? (
                    <span role="img" aria-label="Count unavailable">
                      —
                    </span>
                  ) : (
                    formatCount(item.count)
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                  <span className="inline-flex items-center gap-1.5 text-staff-fg">
                    {item.legal ? (
                      <TriangleAlert
                        role="img"
                        aria-label="Past its legal date"
                        className="size-4 shrink-0 text-staff-danger-fg"
                      />
                    ) : null}
                    {item.label}
                  </span>
                  {item.oldest ? (
                    <span className="shrink-0 text-staff-xs text-staff-muted">{item.oldest}</span>
                  ) : null}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-staff-subtle" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {footer ? <ListFooter footer={footer} Link={Link} /> : null}
    </section>
  );
}
