import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import { MarketingPageShell } from "./marketing-page-shell.js";
import {
  MARKETING_SECTION_PAGE_SUBTITLE_CLASS,
  MARKETING_SECTION_PAGE_TITLE_CLASS,
  MARKETING_SECTION_SPACING,
  MARKETING_SECTION_TITLE_CLASS,
  MarketingSectionHeader,
} from "./marketing-section-header.js";
import { MarketingWorkGrid } from "./marketing-work-card.js";

export type MarketingNotableResultsProps = {
  /** Names the section; the heading's id is `${id}-heading`. */
  id: string;
  heading: string;
  subtitle: string;
  /** The link to all results: the product's own "View all" link. */
  action: ReactNode;
  /** The lot cards, already chosen: one row of four, or two. The section adds none. */
  children: ReactNode;
  className?: string;
};

/**
 * The highest prices of the past year as a titled grid of the product's own lot cards. It owns
 * the section's header, link and spacing; which lots, and how a card looks, are the caller's.
 */
export function MarketingNotableResults({
  id,
  heading,
  subtitle,
  action,
  children,
  className,
}: MarketingNotableResultsProps) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className={cn(MARKETING_SECTION_SPACING, className)}>
      <MarketingPageShell>
        <MarketingSectionHeader
          heading={
            <h2
              id={headingId}
              className={cn(MARKETING_SECTION_TITLE_CLASS, MARKETING_SECTION_PAGE_TITLE_CLASS)}
            >
              {heading}
            </h2>
          }
          subtitle={subtitle}
          subtitleClassName={MARKETING_SECTION_PAGE_SUBTITLE_CLASS}
          action={action}
        />
        <div className="mt-5 md:mt-8">
          <MarketingWorkGrid aria-label={heading} className="md:grid-cols-4">
            {children}
          </MarketingWorkGrid>
        </div>
      </MarketingPageShell>
    </section>
  );
}
