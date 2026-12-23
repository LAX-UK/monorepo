import { Count, type LinkComponent, Skeleton } from "@auction/ui/lax";
import { ChevronRight } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { HomePieceError, type HomePieceState } from "./home-piece-states.js";
import { type AttentionFooter, ListFooter, ListHeader } from "./list-chrome.js";

/** A two-line row (a name and a line under it): 56px, which is what a skeleton row is. */
const TWO_LINE_ROW_PX = 56;

/** How many rows a skeleton, and a failure, are as tall as. */
export const LINK_LIST_PLACEHOLDER_ROWS = 3;

export type LinkListItem = {
  id: string;
  /** Where the link goes, as a noun: "Payouts", "Run settlement". */
  label: string;
  /** One line on what is there: "Transfers to sellers, by status". */
  description?: string;
  href: string;
  /** Records waiting there; shown only above zero. */
  count?: number;
};

/**
 * The places a hub leads to, as one card of rows: label, an optional line on what is there, a
 * count when something waits, and a chevron. Rows are links with 44px targets, in the card style
 * of `AttentionList`, so a hub reads the same as Overview.
 */
export function LinkList({
  items,
  title,
  description,
  footer,
  reserveFooter = false,
  state = "ready",
  retry,
  listName,
  listHref,
  listProper,
  placeholderRows = LINK_LIST_PLACEHOLDER_ROWS,
  Link,
  className,
}: {
  items: readonly LinkListItem[];
  title: string;
  description?: React.ReactNode;
  /** A closing line under the rows, in the style of `AttentionList`'s: "All 8" and where to see them. */
  footer?: AttentionFooter;
  /** Keep the closing line's height while loading or failed, when the loaded list will have a footer. */
  reserveFooter?: boolean;
  /** Loading draws placeholder rows (and the closing line, with a footer); error says so at the same height. */
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  /** What the error says to open instead: "Works". */
  listName?: string;
  listHref?: string;
  /** The list's name is a proper name ("Works"): the error says "open Works", not "open the Works". */
  listProper?: boolean;
  /** The rows the loading and error bodies are as tall as. */
  placeholderRows?: number;
  Link: LinkComponent;
  className?: string;
}) {
  const frameClass = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  const hasFooter = Boolean(footer) || reserveFooter;
  const header = <ListHeader title={title} description={description} />;
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frameClass}>
        {header}
        <ul aria-hidden className="divide-y divide-staff-line-subtle">
          {Array.from({ length: placeholderRows }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
            <li key={index} className="flex min-h-14 flex-col justify-center gap-1.5 px-4 py-2.5">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-32" />
            </li>
          ))}
          {hasFooter ? (
            <li className="flex min-h-11 items-center px-4 py-2">
              <Skeleton className="h-4 w-24" />
            </li>
          ) : null}
        </ul>
      </section>
    );
  }
  if (state === "error") {
    const rules = placeholderRows + (hasFooter ? 1 : 0) - 1;
    return (
      <section aria-label={title} className={frameClass}>
        {header}
        <HomePieceError
          title={title}
          {...(listName ? { listName } : {})}
          {...(listHref ? { listHref } : {})}
          {...(listProper ? { listProper } : {})}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightStyle={{
            minHeight: placeholderRows * TWO_LINE_ROW_PX + (hasFooter ? 44 : 0) + rules,
          }}
        />
      </section>
    );
  }
  if (items.length === 0) return null;
  return (
    <nav aria-label={title} className={frameClass}>
      {header}
      <ul className="divide-y divide-staff-line-subtle">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className="staff-focus-inset group flex min-h-11 items-center gap-3 px-4 py-2.5 text-staff-sm transition-colors hover:staff-overlay-hover"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium text-staff-fg">{item.label}</span>
                {item.description ? (
                  <span className="text-staff-xs text-staff-muted">{item.description}</span>
                ) : null}
              </span>
              {item.count && item.count > 0 ? <Count value={item.count} /> : null}
              <ChevronRight aria-hidden className="size-4 shrink-0 text-staff-subtle" />
            </Link>
          </li>
        ))}
      </ul>
      {footer ? <ListFooter footer={footer} Link={Link} /> : null}
    </nav>
  );
}
