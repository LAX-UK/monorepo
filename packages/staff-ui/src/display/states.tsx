import { LaxIllustration, type LaxIllustrationName } from "@auction/ui/components/lax-illustration";
import { Skeleton } from "@auction/ui/lax";
import { Eye } from "lucide-react";
import { Fragment } from "react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { KEY_VALUE_ROW } from "./key-value-row.js";

type StateProps = {
  title: string;
  description?: React.ReactNode;
  /** One recovery action: "Clear filters", "Try again", "New lot". */
  action?: React.ReactNode;
  className?: string;
  /** Use h2 when the state replaces a page's main content; h3 inside a section. */
  headingLevel?: "h1" | "h2" | "h3";
  /**
   * The drawing from the shared LAX illustration set (the public products use the same set).
   * Each state has a default; pick the object that matches the list ("parcel" for orders).
   */
  illustration?: LaxIllustrationName;
  /** `panel` replaces a list or page; `compact` sits inside a table body or a short section. */
  size?: "panel" | "compact";
};

/**
 * The staff empty state: the public products' layout (drawing, title, one sentence, one action)
 * set denser, on staff tokens.
 */
function StateFrame({
  illustration,
  title,
  description,
  action,
  className,
  headingLevel = "h2",
  size = "panel",
  role,
}: StateProps & { illustration: LaxIllustrationName; role?: "alert" }) {
  const Heading = headingLevel;
  const compact = size === "compact";
  return (
    <div
      {...(role ? { role } : {})}
      data-staff-state={illustration}
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-12",
        className,
      )}
    >
      <LaxIllustration
        name={illustration}
        size="compact"
        className={cn("text-staff-muted", compact ? "w-16" : "mb-1 w-24")}
      />
      <div className="flex max-w-sm flex-col gap-1">
        <Heading className="text-balance font-staff-display text-staff-md font-semibold text-staff-fg">
          {title}
        </Heading>
        {description ? (
          <p className="text-pretty font-staff text-staff-sm text-staff-muted">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1 flex items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Nothing here yet: say what will appear and how to make the first one. */
export function EmptyState({ illustration = "plinth", ...props }: StateProps) {
  return <StateFrame {...props} illustration={illustration} />;
}

/** Filters matched nothing: say so and offer to clear them. */
export function NoResultsState({ illustration = "search", ...props }: StateProps) {
  return <StateFrame {...props} illustration={illustration} />;
}

/** Loading failed: say what failed, without jargon or blame, and offer a retry. */
export function ErrorState({ illustration = "askew", ...props }: StateProps) {
  return <StateFrame {...props} illustration={illustration} role="alert" />;
}

/** A link or record that does not exist (or no longer does). */
export function NotFoundState({ illustration = "ticket", ...props }: StateProps) {
  return <StateFrame {...props} illustration={illustration} />;
}

/**
 * The role cannot open this page: names what is locked, the role that can, and who to ask. Not a
 * 404 and not an empty list, so a shared link explains itself.
 */
export function AccessDeniedState({
  page,
  openedBy,
  actions,
  reason,
  contact = "an admin on your team",
  className,
  headingLevel,
}: {
  /** What is locked: "Payments". The same prop as `LAX.AccessDeniedState`. */
  page: string;
  /** Who can open it: "Finance", or several roles: ["Catalogue manager", "Operations"]. */
  openedBy?: string | readonly string[];
  /** A way on, e.g. back to the person's own overview. The same prop as `LAX.AccessDeniedState`. */
  actions?: React.ReactNode;
  /** The missing permission in plain words, one sentence: "Opening artworks needs catalogue access." */
  reason?: string;
  contact?: string;
  className?: string;
  headingLevel?: "h1" | "h2" | "h3";
}) {
  const name = page;
  const roles = typeof openedBy === "string" ? [openedBy] : (openedBy ?? []);
  const way = actions;
  const who =
    roles.length > 0
      ? `${sentenceStart(name)} is open to the ${ROLE_LIST.format(roles)} ${roles.length === 1 ? "role" : "roles"}. `
      : "";
  return (
    <StateFrame
      illustration="lock"
      title={`You don’t have access to ${name}`}
      description={`${reason ? `${reason} ` : ""}${who}Ask ${contact} if you need it.`}
      {...(way ? { action: way } : {})}
      {...(className ? { className } : {})}
      {...(headingLevel ? { headingLevel } : {})}
    />
  );
}

const ROLE_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

/**
 * A resource opens the sentence, so it takes a capital even when passed in lower case. Only the
 * first character changes: enough for nav labels, but a name that starts in lower case on purpose
 * ("eBay listings") would read "EBay listings", so pass such a name already as it should read.
 */
function sentenceStart(text: string): string {
  return text.charAt(0).toLocaleUpperCase("en-GB") + text.slice(1);
}

/**
 * A quiet marker in a page header for roles that can look but not change. The role is already
 * shown in the account menu, so the marker says only "View only"; the role stays in its tooltip.
 */
export function ViewOnlyBadge({ role }: { role?: string }) {
  return (
    <span
      {...(role ? { title: `Your role: ${role}` } : {})}
      className="inline-flex h-6 shrink-0 items-center whitespace-nowrap gap-1.5 rounded-staff-xs border border-staff-line px-2 text-staff-xs font-medium text-staff-muted"
    >
      <Eye aria-hidden className="size-3.5" strokeWidth={1.75} />
      View only
    </span>
  );
}

/** A block placeholder with the exact geometry of what will load, so nothing shifts. */
export { Skeleton };

/**
 * A titled block on a record page: hairline card, 16px header row with an optional action, then
 * content. The default container for detail pages and panels.
 */
/**
 * A `Section` while it loads, drawn by the same header and rows so nothing moves when the content
 * arrives: the title, the description and the header action only where the real card has them,
 * then label-and-value rows (`facts`), table rows (`table`), picture-and-two-lines rows (`list`)
 * or one switch or checkbox row with its text (`choice`). `rows` is a count (3 when left out), or
 * for `facts`, `choice` and `orderedList` the lines each row's text takes (a value that wraps to
 * two lines is `2`).
 *
 * Two bodies are for a card that edits a chosen thing. `picker` is a combobox bar beside a dashed
 * drop zone (stacked on a phone). `orderedList` is a bordered, reorderable list: a drag handle, the
 * position, a picture, the text and the row's controls, with `footer` adding the add-control bar
 * and the save button under it. A row of 3 lines is a title, a second line and a status line,
 * with a picture; 2 is a title and a status line, with no picture.
 *
 * `variant="plain"` draws the card as the editors that own their markup do: a bordered card with
 * 16px padding (24px from `sm`) and no divider under the header, instead of `Section`'s header
 * row. `status` adds a chip placeholder beside the title.
 */
export function SectionSkeleton({
  rows = 3,
  body = "facts",
  description = false,
  action = false,
  status = false,
  footer = false,
  footnote = false,
  stackBelowMd = false,
  variant = "section",
  title,
  className,
}: {
  rows?: number | readonly number[];
  body?: "facts" | "table" | "choice" | "list" | "blocks" | "orderedList" | "picker";
  /**
   * Whether the real card has a description line under its title. Pass the description itself
   * when the page knows it, to draw it as text so it wraps exactly as the real one does.
   */
  description?: boolean | string;
  action?: boolean;
  /** A status chip beside the title, for a card whose state is shown there. */
  status?: boolean;
  /** `orderedList`: the add-control bar on the left and the save button on the right, under the list. */
  footer?: boolean;
  /** `table`: a note under the rows, as a bar, or as text when the page passes it. */
  footnote?: boolean | string;
  /**
   * `table`: below 768px draw the rows as `DataTable`'s stacked list (a title, a second line and
   * two facts per row, no heading row) instead of table rows, for a table that stacks when
   * narrow. Off by default, which keeps the table rows at every width.
   */
  stackBelowMd?: boolean;
  variant?: "section" | "plain";
  /** The card's real title, when the page knows it: shown as text instead of a placeholder bar. */
  title?: string;
  className?: string;
}) {
  const lines = typeof rows === "number" ? Array.from({ length: rows }, () => 1) : rows;
  const plain = variant === "plain";
  const pad = plain ? "" : "p-4";
  const text = (count: number) =>
    Array.from({ length: count }, (_, line) => (
      <Skeleton
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder lines have no identity
        key={line}
        className={cn("h-3", line === count - 1 && count > 1 ? "w-2/3" : "w-full")}
      />
    ));
  const titleText = title ? (
    <span className="font-staff text-staff-md font-semibold text-staff-fg">{title}</span>
  ) : (
    <Skeleton className="h-4 w-24" />
  );
  const heading = status ? (
    <div className="flex h-5 items-center gap-2">
      {titleText}
      <Skeleton className="h-5 w-16 rounded-staff-xs" />
    </div>
  ) : plain ? (
    <div className="flex h-5 items-center">{titleText}</div>
  ) : (
    titleText
  );
  const descriptionLine =
    typeof description === "string" ? (
      <p className={cn("text-staff-muted", plain ? "text-staff-sm" : "text-staff-xs")}>
        {description}
      </p>
    ) : description ? (
      <Skeleton className={plain ? "my-1 h-3 w-2/3" : "h-3 w-32"} />
    ) : null;
  return (
    <div
      aria-hidden
      className={cn(
        "rounded-staff-lg border border-staff-line bg-staff-surface",
        plain && "flex flex-col gap-4 p-4 sm:p-6",
        className,
      )}
    >
      {plain ? (
        <div className="flex flex-col gap-1">
          {heading}
          {descriptionLine}
        </div>
      ) : (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-staff-line-subtle px-4 py-2.5">
          <div className={cn("flex flex-col", typeof description !== "string" && "gap-1.5")}>
            {heading}
            {descriptionLine}
          </div>
          {action ? <Skeleton className="h-control-sm w-32 rounded-staff-sm" /> : null}
        </div>
      )}
      {body === "facts" ? (
        <div className={cn("@container grid", pad)}>
          {lines.map((count, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
            <div key={index} className={cn(KEY_VALUE_ROW, "items-start")}>
              <Skeleton className="mt-1 h-3 w-24" />
              <div className="flex flex-col gap-2 py-1">{text(count)}</div>
            </div>
          ))}
        </div>
      ) : body === "list" ? (
        <div className={cn("flex flex-col divide-y divide-staff-line-subtle", pad)}>
          {lines.map((_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
            <div key={index} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Skeleton className="size-8 shrink-0" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-40 max-w-full" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : body === "blocks" ? (
        // A header line, then headed blocks of two-column rows: `rows` is each block's row count.
        <div className={cn("flex flex-col gap-5", pad)}>
          <Skeleton className="h-3.5 w-64 max-w-full" />
          {lines.map((count, block) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder blocks have no identity
              key={block}
              className="flex flex-col gap-3 border-t border-staff-line-subtle pt-4 first:border-t-0 first:pt-0"
            >
              <Skeleton className="h-4 w-28" />
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                {Array.from({ length: count }, (_, row) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                  <div key={row} className="flex items-start gap-3">
                    <Skeleton className="size-10 shrink-0" />
                    <div className="flex flex-1 flex-col gap-1.5 pt-0.5">
                      <Skeleton className="h-3.5 w-40 max-w-full" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : body === "choice" ? (
        <div className={cn("flex gap-2.5", plain ? "" : "p-4 py-5.5")}>
          <Skeleton className="h-5 w-8 shrink-0 rounded-full" />
          <div className="flex max-w-prose flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            {text(lines.reduce((sum, count) => sum + count, 0))}
          </div>
        </div>
      ) : body === "picker" ? (
        <div className={cn("grid gap-4 sm:grid-cols-2", pad)}>
          {[false, true].map((dropzone) => (
            <div key={`${dropzone}`} className="flex flex-col gap-1.5">
              <div className="flex h-5 items-center">
                <Skeleton className="h-3 w-24" />
              </div>
              {dropzone ? (
                <Skeleton className="h-35 w-full rounded-staff-lg border border-dashed border-staff-line-strong" />
              ) : (
                <Skeleton className="h-control-md w-full rounded-staff-sm" />
              )}
            </div>
          ))}
        </div>
      ) : body === "orderedList" ? (
        <div className={cn("flex flex-col gap-4", pad)}>
          <ol className="flex list-none flex-col divide-y divide-staff-line-subtle overflow-hidden rounded-staff-lg border border-staff-line p-0">
            {lines.map((count, index) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
                key={index}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2 sm:flex-nowrap sm:gap-3 sm:px-3"
              >
                <span className="flex size-8 shrink-0 items-center justify-center">
                  <Skeleton className="h-4 w-1.5" />
                </span>
                <span className="flex w-5 shrink-0 justify-center">
                  <Skeleton className="h-3 w-2.5" />
                </span>
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {count >= 3 ? <Skeleton className="hidden h-8.5 w-8 shrink-0 sm:block" /> : null}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-col">
                      <div className="flex h-5 items-center">
                        <Skeleton className="h-3.5 w-40 max-w-full" />
                      </div>
                      {count >= 3 ? (
                        <div className="flex h-4 items-center">
                          <Skeleton className="h-3 w-24" />
                        </div>
                      ) : null}
                    </div>
                    <Skeleton className="h-5 w-48 max-w-full rounded-staff-xs" />
                  </div>
                </div>
                <span className="-mb-1 flex w-full shrink-0 items-center justify-end gap-0.5 sm:mb-0 sm:w-auto">
                  {[0, 1, 2].map((icon) => (
                    <span key={icon} className="flex size-8 items-center justify-center">
                      <Skeleton className="size-4" />
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>
          {footer ? (
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-control-md min-w-0 flex-1 rounded-staff-sm sm:w-72 sm:flex-none" />
              <Skeleton className="h-control-md w-28 shrink-0 rounded-staff-sm" />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col">
          <div
            className={cn(
              "h-9 items-center gap-6 border-b border-staff-line px-4",
              stackBelowMd ? "hidden md:flex" : "flex",
            )}
          >
            <Skeleton className="h-3 w-16" />
          </div>
          {lines.map((_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
            <Fragment key={index}>
              <div
                className={cn(
                  "h-11 items-center gap-6 border-b border-staff-line-subtle px-4 last:border-b-0",
                  stackBelowMd ? "hidden md:flex" : "flex",
                )}
              >
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 flex-1" />
              </div>
              {stackBelowMd ? (
                <div className="flex flex-col gap-0.5 border-b border-staff-line-subtle px-4 py-3 last:border-b-0 md:hidden">
                  <div className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-1/2" />
                  </div>
                  <div className="flex h-4 items-center">
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                  <div className="flex h-4 items-center">
                    <Skeleton className="h-3 w-2/5" />
                  </div>
                  <div className="flex h-4 items-center">
                    <Skeleton className="h-3 w-1/4" />
                  </div>
                </div>
              ) : null}
            </Fragment>
          ))}
          {footnote ? (
            <div className="border-t border-staff-line-subtle px-4 py-3">
              {typeof footnote === "string" ? (
                <p className="text-staff-sm text-staff-muted">{footnote}</p>
              ) : (
                <Skeleton className="h-3 w-3/4" />
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function Section({
  title,
  status,
  description,
  action,
  children,
  className,
  bodyClassName,
  id,
}: {
  title: string;
  /** A status badge beside the title, for a record whose state is the point of the section. */
  status?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section
      {...(id ? { id } : {})}
      {...(headingId ? { "aria-labelledby": headingId } : {})}
      className={cn("rounded-staff-lg border border-staff-line bg-staff-surface", className)}
    >
      <header className="flex min-h-12 items-center justify-between gap-3 border-b border-staff-line-subtle px-4 py-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              {...(headingId ? { id: headingId } : {})}
              className="font-staff text-staff-md font-semibold text-staff-fg"
            >
              {title}
            </h2>
            {status}
          </div>
          {description ? <p className="text-staff-xs text-staff-muted">{description}</p> : null}
        </div>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </header>
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}
