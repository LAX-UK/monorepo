import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

/** The look of a section's title and subtitle at page size, shared by every product's sections. */
export const MARKETING_SECTION_TITLE_CLASS =
  "font-headline font-medium tracking-[-0.01em] text-on-surface";
export const MARKETING_SECTION_PAGE_TITLE_CLASS =
  "text-2xl leading-[30px] md:text-[40px] md:leading-[48px]";
export const MARKETING_SECTION_PAGE_SUBTITLE_CLASS = "text-base leading-6 md:text-lg";
/** The family rhythm above a section: 96px on a desktop, 64px on a phone. */
export const MARKETING_SECTION_SPACING = "pt-16 md:pt-24";

export type MarketingSectionHeaderProps = {
  heading: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
  subtitleClassName?: string;
  /**
   * Below 375px, put the action under the title instead of beside it, and let a long one-word
   * title wrap. Off by default; other headers are unchanged.
   */
  stackActionOnNarrow?: boolean;
};

/**
 * One section header for every product: the title on the left and its action ("View all") on the
 * right, sitting on the title's last baseline at every width. The action never wraps above or
 * below the title (unless `stackActionOnNarrow` opts in below 375px); a subtitle runs under the row.
 */
export function MarketingSectionHeader({
  heading,
  subtitle,
  action,
  className,
  subtitleClassName,
  stackActionOnNarrow = false,
}: MarketingSectionHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        className={cn(
          "flex items-baseline-last justify-between gap-4",
          stackActionOnNarrow &&
            "flex-col items-start gap-2 min-[375px]:flex-row min-[375px]:items-baseline-last min-[375px]:gap-4",
        )}
      >
        <div
          className={cn("min-w-0 max-w-[45rem]", stackActionOnNarrow && "[overflow-wrap:anywhere]")}
        >
          {heading}
        </div>
        {action ? <div className="shrink-0 whitespace-nowrap">{action}</div> : null}
      </div>
      {subtitle ? (
        <p
          className={cn(
            "max-w-[45rem] font-headline text-[length:var(--text-display-sm,1.125rem)] font-normal leading-snug text-on-surface-variant",
            subtitleClassName,
          )}
        >
          {subtitle}
        </p>
      ) : null}
    </div>
  );
}
