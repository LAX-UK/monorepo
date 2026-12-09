/**
 * The LAX 45° hatch, defined once. The image placeholder and the illustration set both fill from
 * it, so a hatched surface reads the same wherever it appears; each passes only its own spacing
 * and line weight. Render it inside an SVG `<defs>` and reference it as `fill="url(#id)"`; the
 * hatch takes `currentColor`, so it follows the theme.
 */
export const HATCH_ANGLE_DEG = 45;

export type HatchSpec = {
  /** Distance between lines, in the SVG's user units. */
  readonly spacing: number;
  /** Line width, in the SVG's user units. */
  readonly lineWidth: number;
};

export type HatchPatternProps = HatchSpec & {
  /** Unique per rendered SVG; build it from `useId`. */
  id: string;
};

export function HatchPattern({ id, spacing, lineWidth }: HatchPatternProps) {
  return (
    <pattern
      id={id}
      patternUnits="userSpaceOnUse"
      width={spacing}
      height={spacing}
      patternTransform={`rotate(${HATCH_ANGLE_DEG})`}
      suppressHydrationWarning
    >
      <rect width={spacing} height={spacing} fill="transparent" />
      <rect width={lineWidth} height={spacing} fill="currentColor" />
    </pattern>
  );
}
