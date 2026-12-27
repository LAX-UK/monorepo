import {
  type LinkComponent,
  PlainLink,
  Skeleton,
  StatusBadge,
  type StatusPresentation,
  Tooltip,
} from "@auction/ui/lax";
import { ChevronRight, Tag } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/cn.js";
import { StaffButtonLink } from "../primitives/button-link.js";
import { HomePieceError, type HomePieceState } from "./home-piece-states.js";
import { ListHeader } from "./list-chrome.js";
import { ProgressBar, type ProgressTone } from "./progress-bar.js";
import { StaffPicture } from "./staff-picture.js";

export type ProgressListRowProps = {
  /** The whole row opens this. */
  href: string;
  Link: LinkComponent;
  title: string;
  department: string;
  /** The cover picture; a hatched placeholder when null. */
  cover: string | null;
  /** Where it is in time, worded by the caller: "Opens Thu 24 Dec · In 3 days". */
  dates: string;
  /** What is counted, in words beside the bar: "96 of 120 published". */
  progressLabel: string;
  value: number;
  max: number;
  progressTone?: ProgressTone;
  status: StatusPresentation;
  /** Why it is not ready. They are the status badge's tooltip and are read with the row. */
  blockers?: readonly string[];
  /** Small neutral tags beside the title: "On ATG". */
  tags?: readonly string[];
  /**
   * The sale's short ID, shown after the dates so staff can match the row to a support message or
   * the audit log. The full ID is its tooltip.
   */
  reference?: { short: string; full: string };
  className?: string;
};

/**
 * One row of a progress list (Sales: live and coming up): a cover, the title and department,
 * its dates, a bar with the count in words, a status badge and a chevron. The whole row is one
 * link; the badge sits above it so its tooltip can list what is blocking, on hover and focus.
 */
export function ProgressListRow({
  href,
  Link,
  title,
  department,
  cover,
  dates,
  progressLabel,
  value,
  max,
  progressTone = "neutral",
  status,
  blockers = [],
  tags = [],
  reference,
  className,
}: ProgressListRowProps) {
  const badge = (
    <StatusBadge
      tone={status.tone}
      live={status.live ?? false}
      {...(status.shape ? { shape: status.shape } : {})}
    >
      {status.label}
    </StatusBadge>
  );
  return (
    <li
      className={cn(
        "group relative flex min-h-20 flex-wrap items-center gap-3 sm:flex-nowrap px-4 py-3 transition-colors hover:staff-overlay-hover",
        className,
      )}
    >
      <StaffPicture
        src={cover}
        alt=""
        title={title}
        decorative
        className="size-14 shrink-0 rounded-staff-sm border border-staff-line bg-staff-sunken"
        imgClassName="object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <Link
            href={href}
            className="staff-focus-inset min-w-0 text-staff-sm font-medium text-staff-fg after:absolute after:inset-0 after:content-['']"
          >
            {title}
          </Link>
          {tags.map((tag) => (
            // A tag names a kind, not a state: the badge with a tag glyph in place of the cue.
            <StatusBadge key={tag} tone="neutral" icon={<Tag className="size-3" />}>
              {tag}
            </StatusBadge>
          ))}
        </div>
        <p className="text-staff-xs text-staff-muted">
          {department} · {dates}
          {reference ? (
            <>
              {" · "}
              <span title={reference.full} className="whitespace-nowrap font-mono">
                ID {reference.short}
              </span>
            </>
          ) : null}
        </p>
        <div className="flex items-center gap-3">
          <ProgressBar
            value={value}
            max={max}
            tone={progressTone}
            className="h-1 min-w-16 max-w-48 flex-1"
          />
          <span className="shrink-0 whitespace-nowrap text-staff-xs tabular-nums text-staff-muted">
            {progressLabel}
          </span>
        </div>
      </div>
      {/* On a phone the badge lines up under the text: the picture (size-14) plus the gap (gap-3) is 17 units. */}
      <div className="relative z-10 flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:pl-17">
        {blockers.length > 0 ? (
          <Tooltip label={`Blocking: ${blockers.join("; ")}`} side="left" multiline>
            <span
              // biome-ignore lint/a11y/noNoninteractiveTabindex: the badge's tooltip must reach keyboards
              tabIndex={0}
              className="staff-focus rounded-staff-xs"
            >
              {badge}
            </span>
          </Tooltip>
        ) : (
          badge
        )}
        <ChevronRight aria-hidden className="size-4 text-staff-subtle" />
      </div>
    </li>
  );
}

/** The row's height in every state: a 56px picture and 12px above and below. */
const ROW_HEIGHT = "min-h-20";

function RowSkeleton() {
  return (
    <li aria-hidden className={cn("flex items-center gap-3 px-4 py-3", ROW_HEIGHT)}>
      <Skeleton className="size-14 shrink-0 rounded-staff-sm" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Skeleton className="h-4 w-56 max-w-full" />
        <Skeleton className="h-3 w-40 max-w-full" />
        <Skeleton className="h-1 w-48 max-w-full" />
      </div>
      <Skeleton className="h-5 w-20 shrink-0 max-sm:hidden" />
    </li>
  );
}

const EMPTY_DETAIL = "Live and upcoming sales appear here with what still needs doing.";
const EMPTY_DETAIL_CREATE = `Create a sale, add its lots, then publish it. ${EMPTY_DETAIL}`;

/** How many rows the skeleton and the error draw: what a short list of sales looks like. */
const PLACEHOLDER_ROWS = 3;

/**
 * The card that holds ProgressListRows, with a title and an optional closing link. With no rows
 * it says so and, for a person who can create sales, offers to create the first one. Loading
 * draws three rows at their final size; a failure keeps the same height.
 */
export function ProgressList({
  title,
  description,
  children,
  footer,
  toolbar,
  state = "ready",
  retry,
  listName = "sales list",
  listHref,
  emptyTitle = "No sales yet",
  emptyDetail,
  canCreate = false,
  createLabel = "Create your first sale",
  createHref,
  Link = PlainLink,
  className,
}: {
  title: string;
  /** A line under the title in every state, so the header never changes size: "Live and coming up". */
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  /**
   * A row of controls inside the card, under the header and above the list: a filter, an action.
   * Drawn in every state (loading, error, empty and ready), so pass the same-height placeholder
   * while loading and the card keeps its size. Omit it for no row.
   */
  toolbar?: React.ReactNode;
  state?: HomePieceState;
  /** The Try again control for the error state. */
  retry?: React.ReactNode;
  /** What the error says to open instead: "sales list". */
  listName?: string;
  listHref?: string;
  emptyTitle?: string;
  /**
   * Replaces the empty copy. By default a person who can create sales reads "Create a sale, add
   * its lots, then publish it. Live and upcoming sales appear here with what still needs
   * doing."; anyone else reads only the second sentence, and is never told to create one.
   */
  emptyDetail?: string;
  /** Whether the viewer may create sales: only then does the empty state tell them to, and offer the action. */
  canCreate?: boolean;
  createLabel?: string;
  createHref?: string;
  Link?: LinkComponent;
  className?: string;
}) {
  const frame = cn("rounded-staff-lg border border-staff-line bg-staff-surface", className);
  const heading = (
    <>
      <ListHeader title={title} description={description} />
      {toolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-staff-line-subtle px-4 py-2">
          {toolbar}
        </div>
      ) : null}
    </>
  );
  if (state === "loading") {
    return (
      <section aria-label={title} aria-busy="true" className={frame}>
        {heading}
        <ul className="divide-y divide-staff-line-subtle">
          {Array.from({ length: PLACEHOLDER_ROWS }, (_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
            <RowSkeleton key={index} />
          ))}
        </ul>
      </section>
    );
  }
  if (state === "error") {
    return (
      <section aria-label={title} className={frame}>
        {heading}
        <HomePieceError
          title={title}
          listName={listName}
          {...(listHref ? { listHref } : {})}
          {...(retry ? { retry } : {})}
          Link={Link}
          heightClassName="min-h-60"
        />
      </section>
    );
  }
  if (React.Children.toArray(children).length === 0) {
    return (
      <section aria-label={title} className={frame}>
        {heading}
        <div className="flex flex-col items-start gap-1 px-4 py-4 text-staff-sm">
          <p className="font-medium text-staff-fg">{emptyTitle}</p>
          <p className="max-w-prose text-staff-muted">
            {emptyDetail ?? (canCreate ? EMPTY_DETAIL_CREATE : EMPTY_DETAIL)}
          </p>
          {canCreate && createHref ? (
            <StaffButtonLink
              href={createHref}
              variant="primary"
              size="sm"
              Link={Link}
              className="mt-2"
            >
              {createLabel}
            </StaffButtonLink>
          ) : null}
        </div>
        {footer}
      </section>
    );
  }
  return (
    <section aria-label={title} className={frame}>
      {heading}
      <ul className="divide-y divide-staff-line-subtle">{children}</ul>
      {footer}
    </section>
  );
}
