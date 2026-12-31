import { cn } from "@auction/ui";
import type { HTMLAttributes, ReactNode } from "react";

export type MarketingPageBodyProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

/**
 * The one wrapper around a whole client page (header, content, footer, bottom bar).
 * It clips sideways overflow so one wide child can never make the page scroll sideways on a
 * phone. `clip`, unlike `hidden`, makes no scroll container, so sticky headers, fixed bars,
 * drawers and the smooth-scroll engine behave as before.
 */
export function MarketingPageBody({ children, className, ...rest }: MarketingPageBodyProps) {
  return (
    <div className={cn("overflow-x-clip", className)} {...rest}>
      {children}
    </div>
  );
}
