import { cn } from "../lib/utils.js";
import { formatCount } from "./count.js";

export type CountTone = "neutral" | "attention";

export function Count({
  value,
  tone = "neutral",
  label,
  className,
}: {
  value: number;
  tone?: CountTone;
  /** Read after the number by assistive technology: "3 waiting". */
  label?: string;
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
      {formatCount(value)}
      {label ? <span className="sr-only"> {label}</span> : null}
    </span>
  );
}
