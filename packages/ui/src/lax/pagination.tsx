import { ChevronLeft, ChevronRight } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { type LinkComponent, PlainLink } from "./link.js";

/** One slot in the row: a page number, or a gap standing for the pages left out. */
export type PaginationItem = number | "gap";

/**
 * The pages to show: the first, the last, the current one and `siblings` either side of it, with
 * a gap wherever pages are left out (a gap never stands for a single page: that page is shown).
 */
export function paginationItems(page: number, pageCount: number, siblings = 1): PaginationItem[] {
  if (pageCount < 1) return [];
  const current = Math.min(Math.max(1, page), pageCount);
  const wanted = new Set<number>([1, pageCount, current]);
  for (let offset = 1; offset <= siblings; offset++) {
    wanted.add(current - offset);
    wanted.add(current + offset);
  }
  const pages = [...wanted].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const items: PaginationItem[] = [];
  let previous = 0;
  for (const n of pages) {
    const skipped = n - previous - 1;
    if (skipped === 1) items.push(previous + 1);
    else if (skipped > 1) items.push("gap");
    items.push(n);
    previous = n;
  }
  return items;
}

export type PaginationProps = {
  /** The current page, 1-based. */
  page: number;
  pageCount: number;
  /** Each page's URL, or `null` for a page that has none. Pages are links, so each can be opened and crawled. */
  hrefFor?: (page: number) => string | null;
  /** Without `hrefFor`: pages are buttons that call this. */
  onPageChange?: (page: number) => void;
  /** The router's link (`next/link`); a plain anchor by default. */
  linkComponent?: LinkComponent;
  /** How many pages show either side of the current one. */
  siblings?: number;
  /** How a page number is written: "01" for the marketing pages. */
  formatPage?: (page: number) => string;
  previousLabel?: string;
  nextLabel?: string;
  /** Names the landmark ("Sales pages"). */
  label?: string;
  className?: string;
};

const CELL =
  "lax-focus lax-target inline-flex min-h-lax-control-md min-w-lax-control-md items-center justify-center rounded-lax-control px-2 text-lax-13 font-medium tabular-nums";
const LIVE = "text-lax-fg hover:bg-lax-hover active:bg-lax-pressed";
const CURRENT = "bg-lax-ink text-lax-on-ink";
const OFF = "cursor-not-allowed text-lax-disabled-fg";

/**
 * Page links for a long list: previous, a window of pages around the current one with the first
 * and last, and next. On a phone the numbers between are left out and the labels hide, so the row
 * fits. The current page is `aria-current="page"`. A previous or next with nowhere
 * to go is a real `<button disabled>` (out of the tab order, announced as dimmed), never a link
 * to nothing.
 */
export function Pagination({
  page,
  pageCount,
  hrefFor,
  onPageChange,
  linkComponent: Link = PlainLink,
  siblings = 1,
  formatPage = String,
  previousLabel = "Previous",
  nextLabel = "Next",
  label = "Pagination",
  className,
}: PaginationProps) {
  if (pageCount <= 1) return null;
  const current = Math.min(Math.max(1, page), pageCount);

  const control = (target: number, className: string, children: React.ReactNode, aria = {}) => {
    const href = hrefFor?.(target) ?? null;
    if (href) {
      return (
        <Link href={href} className={className} {...aria}>
          {children}
        </Link>
      );
    }
    return (
      <button
        type="button"
        className={className}
        onClick={() => onPageChange?.(target)}
        disabled={!onPageChange}
        {...aria}
      >
        {children}
      </button>
    );
  };

  const step = (side: "previous" | "next") => {
    const previous = side === "previous";
    const target = previous ? current - 1 : current + 1;
    const enabled = previous ? current > 1 : current < pageCount;
    const text = previous ? previousLabel : nextLabel;
    const Icon = previous ? ChevronLeft : ChevronRight;
    const content = (
      <>
        {previous ? <Icon aria-hidden className="size-4" /> : null}
        <span className="max-sm:sr-only">{text}</span>
        {previous ? null : <Icon aria-hidden className="size-4" />}
      </>
    );
    return enabled ? (
      control(target, cn(CELL, LIVE, "gap-1"), content)
    ) : (
      <button type="button" disabled className={cn(CELL, OFF, "gap-1")}>
        {content}
      </button>
    );
  };

  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>{step("previous")}</li>
        {paginationItems(current, pageCount, siblings).map((item, index) => (
          <li
            key={item === "gap" ? `gap-${index}` : item}
            // On a phone only the first, current and last pages stay, so the row fits 44px targets.
            className={
              item === "gap" || item === current || item === 1 || item === pageCount
                ? undefined
                : "max-sm:hidden"
            }
          >
            {item === "gap" ? (
              <span aria-hidden className={cn(CELL, "text-lax-muted")}>
                …
              </span>
            ) : item === current ? (
              // The page you are on goes nowhere: never a click handler, never onPageChange.
              hrefFor?.(item) ? (
                <Link
                  href={hrefFor(item) as string}
                  className={cn(CELL, CURRENT)}
                  aria-current="page"
                  aria-label={`Page ${item}`}
                >
                  {formatPage(item)}
                </Link>
              ) : (
                <span className={cn(CELL, CURRENT)} aria-current="page">
                  <span className="sr-only">Page </span>
                  {formatPage(item)}
                </span>
              )
            ) : (
              control(item, cn(CELL, LIVE), formatPage(item), { "aria-label": `Page ${item}` })
            )}
          </li>
        ))}
        <li>{step("next")}</li>
      </ul>
    </nav>
  );
}
