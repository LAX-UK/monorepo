import type { PageHeaderProps } from "@auction/ui/components/page-header";
import { pageTitleClass } from "@auction/ui/lax/styles";
import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

/**
 * The description's type, shared with its loading placeholder so a line of either is the same
 * height. This is the description's established type (leading-relaxed, 22.75px), unchanged.
 */
export const WORKSPACE_DESCRIPTION_CLASS = "font-body text-sm leading-relaxed";

export type WorkspacePageHeaderProps = Omit<PageHeaderProps, "title"> & {
  title: ReactNode;
  meta?: ReactNode;
  /** The masthead line above the title (the date on Home). Quiet, and not a heading. */
  eyebrow?: ReactNode;
  /**
   * While loading: stands where the description will be, at its line height, so the content below
   * does not move when the description arrives. Ignored once there is a description.
   */
  descriptionSkeleton?: ReactNode;
  listHeadingId?: string;
};

/**
 * The workspace page header (organisation workspace and staff areas): single h1 per page. On a
 * phone it is the large title, which the workspace bar takes over once the page scrolls past it.
 */
export function WorkspacePageHeader({
  meta,
  eyebrow,
  descriptionSkeleton,
  title,
  listHeadingId,
  className,
  description,
  breadcrumbs,
  actions,
}: WorkspacePageHeaderProps) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between lg:gap-6",
        "mb-0 border-0 pb-0",
        className,
      )}
    >
      <div className="w-full lg:flex-1 lg:pr-8">
        {breadcrumbs ? (
          <div className="mb-4 text-lax-muted [&_a]:text-lax-ink [&_a]:underline-offset-4 hover:[&_a]:underline">
            {breadcrumbs}
          </div>
        ) : null}
        {meta ? <div className="mb-2 text-lax-muted">{meta}</div> : null}
        {eyebrow ? <div className="mb-1">{eyebrow}</div> : null}
        <h1 id={listHeadingId} className={pageTitleClass} data-page-title="">
          {title}
        </h1>
        {description ? (
          <p
            className={cn(
              "mt-2 max-w-[640px] text-pretty text-lax-muted",
              WORKSPACE_DESCRIPTION_CLASS,
            )}
          >
            {description}
          </p>
        ) : descriptionSkeleton ? (
          <div className="mt-2 max-w-[640px]">{descriptionSkeleton}</div>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
