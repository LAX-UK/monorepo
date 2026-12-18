import { cn } from "../lib/utils.js";

/**
 * The busy glyph: a ring with a gap that turns. It is the mark `Button` shows while it works and
 * the one a status icon uses ("Checking…", "Saving…") instead of a hand-made `animate-spin`.
 * Decorative (`aria-hidden`): the surrounding text or `aria-busy` says what is happening. Under
 * reduced motion it stops turning but stays drawn, so the state is still visible.
 */
export function BusyMark({ className }: { className?: string }) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative; the label or aria-busy says what is happening
    <svg
      aria-hidden
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      data-lax-busy-mark=""
      className={cn("size-4 shrink-0 animate-spin motion-reduce:animate-none", className)}
    >
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}
