import { cn } from "../lib/utils.js";

/**
 * The filter chip look as a class list. A plain module, so a server component or a link the
 * caller renders itself (e.g. `FilterRow`) can use it; `FilterChip` and its siblings draw with it.
 */
export type ChipState = {
  /** The choice that is on. */
  selected?: boolean | undefined;
  /** The choice has no results; shown dashed and quiet, and cannot be pressed. */
  unavailable?: boolean | undefined;
};

export type ChipLayout = "pill" | "row";

export function filterChipClass({
  selected = false,
  unavailable = false,
  layout = "pill",
}: ChipState & { layout?: ChipLayout }) {
  return cn(
    "inline-flex shrink-0 select-none items-center gap-1.5 whitespace-nowrap border bg-lax-surface font-lax text-lax-14",
    "transition-[background-color,border-color,color]",
    "lax-focus [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
    layout === "pill"
      ? "lax-target h-lax-control-md rounded-lax-pill px-3.5"
      : "min-h-lax-control-lg w-full justify-start rounded-lax-control px-4 py-2",
    unavailable
      ? "cursor-not-allowed border-dashed border-lax-line-strong font-medium text-lax-subtle"
      : selected
        ? "lax-overlay-selected border-lax-ink font-semibold text-lax-fg shadow-[inset_0_0_0_0.5px_var(--lax-ink)]"
        : "border-lax-line-strong font-medium text-lax-fg hover:lax-overlay-hover hover:border-lax-line-hover data-[state=open]:lax-overlay-pressed",
  );
}
