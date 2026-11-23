import { cn } from "../lib/utils.js";

export type ProgressBarProps = {
  /** How full the bar is, 0–100, clamped. Fractions are kept, so the fill lands where a width would. */
  percent: number;
  /**
   * The accessible name ("Lots complete", "Uploading photo.jpg"). Omit it only when the bar
   * repeats progress already stated in words beside it: the bar is then hidden from assistive tech.
   */
  label?: string;
  /** The accessible value when it counts something other than percent: 12 of 40 lots. Otherwise the
      whole percent. */
  valueNow?: number;
  valueMax?: number;
  /** The value in words, when the numbers alone would not say it: "12 of 40 done". */
  valueText?: string;
  /** The track: height, colour and radius. A thin neutral pill by default. */
  className?: string;
  /** The fill's colour (and radius, when the track is not a pill). Ink by default. */
  fillClassName?: string;
  /** The caller's name for the fill's colour ("neutral", "danger"), set as `data-tone` on the fill. */
  tone?: string;
};

/**
 * How far along something is, as a thin bar. The fill is always the track's full width and slides
 * in from the left with `transform`, so it moves on the compositor rather than re-laying out the
 * page as a width animation would (TCM-22; docs/design/motion.md, "Compositor only"). Its leading
 * end keeps its own rounding and the track's rounding clips the other, so it looks exactly like a
 * bar of that width. It moves over the enter duration on the LAX ease-out, and not at all under
 * reduced motion.
 */
export function ProgressBar({
  percent,
  label,
  valueNow,
  valueMax = 100,
  valueText,
  className,
  fillClassName,
  tone,
}: ProgressBarProps) {
  const filled = Math.max(0, Math.min(100, percent));
  const named = label !== undefined;
  return (
    <div
      role={named ? "progressbar" : undefined}
      aria-hidden={named ? undefined : true}
      aria-label={label}
      aria-valuemin={named ? 0 : undefined}
      aria-valuemax={named ? valueMax : undefined}
      aria-valuenow={named ? (valueNow ?? Math.round(filled)) : undefined}
      aria-valuetext={named ? valueText : undefined}
      data-progress-bar=""
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-lax-sunken", className)}
    >
      <div
        data-progress-fill=""
        data-tone={tone}
        className={cn(
          "h-full w-full rounded-full bg-lax-ink",
          "transition-transform duration-[var(--lax-motion-enter)] ease-[var(--lax-ease-out)] motion-reduce:transition-none",
          fillClassName,
        )}
        style={{ transform: `translateX(${filled - 100}%)` }}
      />
    </div>
  );
}
