import { cn } from "@auction/staff-ui";
import type * as React from "react";

/**
 * Needs you beside Assigned to you (H6, H18). Two equal columns from 1024px, one column below it.
 * Cards size to their content and never stretch to match a neighbour (`items-start`). When
 * Assigned to you has nothing to show (or is absent, as for Read-only) Needs you takes the full
 * width: the second column exists only while a child carries the Assigned marker, so each block
 * streams on its own and the row still lays out right.
 */
export function NeedsYouRowLayout({
  children,
  className,
}: {
  /** Needs you, then Assigned to you. */
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 items-start gap-6 lg:has-[[data-home-assigned]]:grid-cols-2",
        className,
      )}
    >
      {children}
    </div>
  );
}
