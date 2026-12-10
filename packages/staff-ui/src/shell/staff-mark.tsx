import { BID_MARK } from "@auction/branding/bid-mark";
import { LAX_MARK, LAX_MARK_MIST } from "@auction/branding/lax-mark";
import { cn } from "../lib/cn.js";

/** The marks a staff tool can wear. Add a tool's mark here; nothing else changes. */
type MarkGeometry = {
  viewBox: string;
  width: number;
  height: number;
  ink: readonly string[];
  mist: readonly string[];
};

const MARKS = {
  /** The plain LAX mark (lax admin, and every product but Bid). */
  lax: LAX_MARK,
  /** Bid's own mark: the A holds the auction gavel. */
  bid: BID_MARK,
} as const satisfies Record<string, MarkGeometry>;

export type StaffMarkKind = keyof typeof MARKS;

/**
 * A staff tool's mark at a given height in pixels. The strokes follow the text colour, so they are
 * the ink in light mode and the foreground in dark; only the slash keeps its own light grey.
 */
export function StaffMark({
  mark,
  height,
  className,
}: {
  mark: StaffMarkKind;
  height: number;
  className?: string;
}) {
  const geometry: MarkGeometry = MARKS[mark];
  const aspect = geometry.width / geometry.height;
  return (
    <svg
      data-testid="staff-mark"
      data-mark={mark}
      aria-hidden="true"
      focusable="false"
      viewBox={geometry.viewBox}
      width={Math.round(height * aspect * 100) / 100}
      height={height}
      className={cn("shrink-0 text-staff-fg", className)}
    >
      <g fill="currentColor">
        {geometry.ink.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g fill={LAX_MARK_MIST}>
        {geometry.mist.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
