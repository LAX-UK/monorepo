import { cn } from "../lib/utils.js";
import { formatCount } from "./count.js";

export type CountTone = "neutral" | "attention";

export function Count({
  value,
  tone = "neutral",
  label,
  max,
  className,
}: {
  value: number;
  tone?: CountTone;
  /** Read after the number by assistive technology: "3 waiting". */
  label?: string;
  /** Above this the badge reads "99+" (for `max={99}`) instead of the number. */
  max?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-lax-12 font-medium tabular-nums",
        tone === "attention"
          ? "bg-lax-ink text-lax-on-ink"
          : "bg-lax-neutral-bg text-lax-neutral-fg",
        className,
      )}
    >
      {max !== undefined && value > max ? `${formatCount(max)}+` : formatCount(value)}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}
