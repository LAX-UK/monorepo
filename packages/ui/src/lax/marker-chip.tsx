import { ArrowUpRight } from "lucide-react";
import { cn } from "../lib/utils.js";

/**
 * A small neutral outlined chip that says where something happens ("Bidding on ATG"). It is not a
 * state: it is outlined, never filled, and never takes a status colour, so it cannot be read as a
 * second status pill beside the state pill. The words are the caller's.
 */
export function MarkerChip({
  children,
  outbound = false,
  className,
}: {
  children: string;
  /** The place is another site: draws the arrow, which is decoration (the words carry the meaning). */
  outbound?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-lax-pill border border-lax-line-strong px-2.5 font-lax text-lax-12 font-medium leading-none text-lax-muted",
        className,
      )}
    >
      {children}
      {outbound ? <ArrowUpRight className="size-3 shrink-0" aria-hidden /> : null}
    </span>
  );
}
