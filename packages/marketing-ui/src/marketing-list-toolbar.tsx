"use client";

import { MARKETING_CATALOG_GUTTER, STICKY_UNDER_HEADER_TOP } from "@auction/branding";
import { cn } from "@auction/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { MarketingToolbarRow } from "./marketing-toolbar-row.js";

export type MarketingListToolbarProps = {
  /** Result count or context line (e.g. "24 lots"). */
  countLabel?: string;
  /** Hide the count from `lg` up. */
  countMobileOnly?: boolean;
  /** Desktop-only inline filters (`hidden` below `lg`). */
  filters?: ReactNode;
  sort?: ReactNode;
  /** View switcher, copy link, etc. */
  trailing?: ReactNode;
  /** Mobile/tablet filter sheet trigger (`lg:hidden`). */
  mobileFilterTrigger?: ReactNode;
  /** When true, trailing controls move to a second row on mobile (use sparingly). */
  stackTrailingOnMobile?: boolean;
  /** Full-width row below the primary toolbar (e.g. archive year + medium chips). */
  secondaryRow?: ReactNode;
  /** Full-width removable active filter chips inside the sticky shell. */
  activeFiltersRow?: ReactNode;
  /** Override sticky `top` offset (e.g. sale page stacks below anchor tabs). */
  stickyTopClassName?: string;
  /** False when the toolbar sits inside a column that already has page gutters. */
  gutter?: boolean;
  className?: string;
};

/** Sticky glass toolbar for marketing catalogue pages. */
export function MarketingListToolbar({
  countLabel,
  countMobileOnly = false,
  filters,
  sort,
  trailing,
  mobileFilterTrigger,
  stackTrailingOnMobile = false,
  secondaryRow,
  activeFiltersRow,
  stickyTopClassName = STICKY_UNDER_HEADER_TOP,
  gutter = true,
  className,
}: MarketingListToolbarProps) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setScrolled(!entry.isIntersecting);
      },
      { root: null, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div
        ref={sentinelRef}
        className="pointer-events-none h-px w-full max-w-[var(--container-max,1440px)]"
        aria-hidden
      />
      <div
        data-scrolled={scrolled ? "true" : undefined}
        className={cn(
          "sticky z-30 border-b border-border-hairline bg-surface/85 backdrop-blur-md motion-safe:transition-shadow motion-safe:duration-[var(--lax-motion-enter)]",
          stickyTopClassName,
          scrolled &&
            "shadow-[0_4px_12px_-12px_rgba(0,0,0,0.15)] dark:shadow-[0_4px_12px_-12px_rgba(0,0,0,0.35)]",
          className,
        )}
      >
        <div
          className={cn(
            "mx-auto max-w-[var(--container-max,1440px)] py-1.5 md:py-2",
            gutter && MARKETING_CATALOG_GUTTER,
          )}
        >
          <MarketingToolbarRow
            {...(countLabel ? { countLabel } : {})}
            countMobileOnly={countMobileOnly}
            {...(filters ? { filters } : {})}
            {...(sort ? { sort } : {})}
            {...(trailing ? { trailing } : {})}
            {...(mobileFilterTrigger ? { mobileFilterTrigger } : {})}
            stackTrailingOnMobile={stackTrailingOnMobile}
            {...(secondaryRow ? { secondaryRow } : {})}
            {...(activeFiltersRow ? { activeFiltersRow } : {})}
          />
        </div>
      </div>
    </>
  );
}
