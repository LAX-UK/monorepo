import { cn } from "@auction/ui";
import { Children, type ReactNode, isValidElement } from "react";
import { MarketingCardReveal } from "./motion/index.js";

export const MARKETING_ARTIST_GRID_CLASS =
  "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:gap-x-6 2xl:grid-cols-4";

export type MarketingArtistGridProps = {
  children: ReactNode;
  "aria-label"?: string;
  className?: string;
};

/** Directory grid: two columns on phones, three beside the filter rail, four on wide screens. */
export function MarketingArtistGrid({
  children,
  "aria-label": ariaLabel,
  className,
}: MarketingArtistGridProps) {
  return (
    <ul
      className={cn(MARKETING_ARTIST_GRID_CLASS, className)}
      aria-label={ariaLabel}
      data-testid="marketing-artist-grid"
    >
      {Children.toArray(children).map((child, index) => (
        <li
          key={isValidElement(child) && child.key != null ? child.key : index}
          className="min-w-0"
        >
          <MarketingCardReveal index={index}>{child}</MarketingCardReveal>
        </li>
      ))}
    </ul>
  );
}
