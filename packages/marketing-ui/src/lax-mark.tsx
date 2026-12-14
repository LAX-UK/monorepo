import { BID_MARK } from "@auction/branding/bid-mark";
import { LAX_MARK, LAX_MARK_MIST } from "@auction/branding/lax-mark";
import { cn } from "@auction/ui";

/** Which mark to draw: Bid's (the A holds the gavel) or the plain LAX mark every other product uses. */
export type LaxMarkKind = "bid" | "lax";

const MARKS = {
  bid: { geometry: BID_MARK, label: "LAX Bid" },
  lax: { geometry: LAX_MARK, label: "LAX" },
} as const satisfies Record<LaxMarkKind, unknown>;

export type LaxMarkProps = {
  mark: LaxMarkKind;
  /** Size it with a height utility (e.g. `h-7 w-auto`); the SVG keeps its proportions. */
  className?: string;
};

/**
 * A product's mark on its own, inline, drawn like `LaxLockup`: the strokes take the text colour, so
 * they follow the theme (and a header over a photograph), and the slash keeps its light grey.
 */
export function LaxMark({ mark, className }: LaxMarkProps) {
  const { geometry, label } = MARKS[mark];
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={geometry.viewBox}
      width={geometry.width}
      height={geometry.height}
      role="img"
      aria-label={label}
      className={cn("lax-lockup", className)}
      fill="currentColor"
    >
      <title>{label}</title>
      {geometry.ink.map((d) => (
        <path key={d} d={d} />
      ))}
      {geometry.mist.map((d) => (
        <path key={d} d={d} fill={LAX_MARK_MIST} />
      ))}
    </svg>
  );
}
