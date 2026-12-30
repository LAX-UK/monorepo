import type { ReactNode } from "react";
import { cn } from "../lib/utils.js";

/**
 * A card of rows separated by hairlines: a white surface with a hairline border and 12px radius.
 * It is a list, so its children are `li` rows; the card clips them to its rounded corners.
 */
export function ListCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul
      className={cn(
        "rounded-lax-card border border-border-hairline bg-surface",
        "divide-y divide-border-hairline overflow-hidden",
        className,
      )}
    >
      {children}
    </ul>
  );
}
