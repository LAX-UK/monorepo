import { cn } from "@auction/ui/lib/utils";

/**
 * The arrow after a link, button or chip that leaves lax.bid for a partner's site. It is
 * decoration: the words and the line under the button already say where it goes, and the link
 * opens in the same tab, so nothing is announced. Drawn inline so no icon library rides along.
 */
export function OutboundMark({ className }: { className?: string }) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorative; the link's words say where it goes
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={cn("size-3.5 shrink-0", className)}
    >
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  );
}
