import { LAX_MARK, LAX_MARK_MIST } from "@auction/branding/lax-mark";
import { cn } from "../lib/cn.js";

const ASPECT = LAX_MARK.width / LAX_MARK.height;

/**
 * The plain LAX mark at a given height in pixels. The strokes follow the text colour, so they are
 * the ink in light mode and the foreground in dark; only the slash keeps its own light grey.
 */
export function LaxMark({ height, className }: { height: number; className?: string }) {
  return (
    <svg
      data-testid="lax-mark"
      aria-hidden="true"
      focusable="false"
      viewBox={LAX_MARK.viewBox}
      width={Math.round(height * ASPECT * 100) / 100}
      height={height}
      className={cn("shrink-0 text-staff-fg", className)}
    >
      <g fill="currentColor">
        {LAX_MARK.ink.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g fill={LAX_MARK_MIST}>
        {LAX_MARK.mist.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
