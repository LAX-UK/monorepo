import { LaxIllustration, type LaxIllustrationName } from "@auction/ui/components/lax-illustration";
import { Skeleton } from "@auction/ui/lax";
import { Eye } from "lucide-react";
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
  resource,
  requiredRole,
  requiredRoles,
  contact = "an admin on your team",
  action,
  className,
  headingLevel,
}: {
  /** What is locked: "Payments". */
  resource: string;
  /** Who can open it: "Finance". */
  requiredRole?: string;
  /** Several roles that can open it: ["Catalogue manager", "Operations"]. */
  requiredRoles?: readonly string[];
  contact?: string;
  /** A way on, e.g. back to the person's own overview. */
  action?: React.ReactNode;
  className?: string;
  headingLevel?: "h1" | "h2" | "h3";
}) {
  const roles = requiredRoles?.length ? requiredRoles : requiredRole ? [requiredRole] : [];
  const who =
    roles.length > 0
      ? `${sentenceStart(resource)} is open to the ${ROLE_LIST.format(roles)} ${roles.length === 1 ? "role" : "roles"}. `
      : "";
  return (
    <StateFrame
      illustration="lock"
      title={`You don’t have access to ${resource}`}
      description={`${who}Ask ${contact} if you need it.`}
      {...(action ? { action } : {})}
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
 * or one switch or checkbox row with its text (`choice`). `rows` is a count, or for `facts` and `choice` the lines each row's text
 * takes (a value that wraps to two lines is `2`).
 */
export function SectionSkeleton({
  rows,
  body = "facts",
  description = false,
  action = false,
  title,
  className,
}: {
  rows: number | readonly number[];
  body?: "facts" | "table" | "choice" | "list";
  description?: boolean;
  action?: boolean;
  /** The card's real title, when the page knows it: shown as text instead of a placeholder bar. */
  title?: string;
  className?: string;
}) {
  const lines = typeof rows === "number" ? Array.from({ length: rows }, () => 1) : rows;
  const text = (count: number) =>
    Array.from({ length: count }, (_, line) => (
      <Skeleton
        // biome-ignore lint/suspicious/noArrayIndexKey: placeholder lines have no identity
        key={line}
        className={cn("h-3", line === count - 1 && count > 1 ? "w-2/3" : "w-full")}
      />
    ));
  return (
    <div
      aria-hidden
      className={cn("rounded-staff-lg border border-staff-line bg-staff-surface", className)}
    >
      <div className="flex min-h-12 items-center justify-between gap-3 border-b border-staff-line-subtle px-4 py-2.5">
        <div className="flex flex-col gap-1.5">
          {title ? (
            <span className="font-staff text-staff-md font-semibold text-staff-fg">{title}</span>
          ) : (
            <Skeleton className="h-4 w-24" />
          )}
          {description ? <Skeleton className="h-3 w-32" /> : null}
        </div>
        {action ? <Skeleton className="h-control-sm w-32 rounded-staff-sm" /> : null}
      </div>
      {body === "facts" ? (
        <div className="@container grid p-4">
          {lines.map((count, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
            <div key={index} className={cn(KEY_VALUE_ROW, "items-start")}>
              <Skeleton className="mt-1 h-3 w-24" />
              <div className="flex flex-col gap-2 py-1">{text(count)}</div>
            </div>
          ))}
        </div>
      ) : body === "list" ? (
        <div className="flex flex-col divide-y divide-staff-line-subtle p-4">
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
      ) : body === "choice" ? (
        <div className="flex gap-2.5 p-4 py-5.5">
          <Skeleton className="h-5 w-8 shrink-0 rounded-full" />
          <div className="flex max-w-prose flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            {text(lines.reduce((sum, count) => sum + count, 0))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col">
          <div className="flex h-9 items-center gap-6 border-b border-staff-line px-4">
            <Skeleton className="h-3 w-16" />
          </div>
          {lines.map((_, index) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity
              key={index}
              className="flex h-11 items-center gap-6 border-b border-staff-line-subtle px-4 last:border-b-0"
            >
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 flex-1" />
            </div>
          ))}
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
