import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import { MarketingPageShell } from "./marketing-page-shell.js";
import { MarketingSectionHeader } from "./marketing-section-header.js";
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
    <section aria-labelledby={headingId} className={cn("pt-16 md:pt-24", className)}>
      <MarketingPageShell>
        <MarketingSectionHeader
          heading={
            <h2
              id={headingId}
              className="font-headline text-2xl font-medium leading-[30px] tracking-[-0.01em] text-on-surface md:text-[40px] md:leading-[48px]"
            >
              {heading}
            </h2>
          }
          subtitle={subtitle}
          subtitleClassName="text-base leading-6 md:text-lg"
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
