import { BID_MARK } from "@auction/branding/bid-mark";
import { LAX_MARK_MIST } from "@auction/branding/lax-mark";
import { cn } from "@auction/ui/lib/utils";

/**
 * Bid's mark on its own: the A holds the auction gavel. Drawn like `LaxLockup`: the strokes take
 * the text colour, so they follow the theme and the on-dark header, and the slash keeps its light
 * grey. Size it with a height utility (e.g. `h-7 w-auto`); the SVG keeps its proportions.
 */
export function BidMark({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={BID_MARK.viewBox}
      width={BID_MARK.width}
      height={BID_MARK.height}
      role="img"
      aria-label="LAX Bid"
      className={cn("lax-lockup", className)}
      fill="currentColor"
    >
      <title>LAX Bid</title>
      {BID_MARK.ink.map((d) => (
        <path key={d} d={d} />
      ))}
      {BID_MARK.mist.map((d) => (
        <path key={d} d={d} fill={LAX_MARK_MIST} />
      ))}
    </svg>
  );
}
