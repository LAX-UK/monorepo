import { ScrollRowWithArrows, cn } from "@auction/ui";
import type { ReactNode } from "react";

export type MarketingChipStripProps = {
  children: ReactNode;
  /** Accessible name when the strip is a navigational region. */
  "aria-label"?: string;
  className?: string;
  /** Allow chips to wrap on large screens (active filters). */
  wrapOnDesktop?: boolean;
};

/**
 * Single-row horizontal scroll for filter/category chips (marketing catalogue): an edge fade on the
 * side that hides more, and previous/next arrows for a mouse when the chips overflow.
 */
export function MarketingChipStrip({
  children,
  "aria-label": ariaLabel,
  className,
  wrapOnDesktop = false,
}: MarketingChipStripProps) {
  return (
    <ScrollRowWithArrows
      aria-label={ariaLabel}
      className={cn(
        // Room for the 2px focus ring offset by 2px, which the scroll row would clip; the negative
        // margin keeps the layout where it was.
        "-my-1 w-full py-1",
        wrapOnDesktop && "md:flex-wrap md:overflow-visible md:[mask-image:none]",
        className,
      )}
    >
      <div
        className={cn(
          "inline-flex min-w-full items-center gap-2",
          wrapOnDesktop && "md:inline-flex md:min-w-0 md:flex-wrap",
        )}
      >
        {children}
      </div>
    </ScrollRowWithArrows>
  );
}
