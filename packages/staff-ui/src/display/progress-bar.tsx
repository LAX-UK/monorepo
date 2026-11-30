import { ProgressBar as LaxProgressBar } from "@auction/ui/lax";
import { cn } from "../lib/cn.js";

export type ProgressTone = "neutral" | "warning" | "danger";

/** The fill colour per tone: extend here rather than branching in the component. */
const FILL_BY_TONE: Record<ProgressTone, string> = {
  neutral: "bg-staff-ink",
  warning: "bg-staff-warning-dot",
  danger: "bg-staff-danger-dot",
};

/**
 * How far along something is, as a thin bar with a readable name ("12 of 40 lots complete").
 * The number it stands for belongs beside it in words; the bar only adds the shape. Drawn by the
 * kit ProgressBar (@auction/ui/lax), whose fill slides with transform, in the staff colours.
 * Without a label the bar is hidden from assistive tech: leave it out only where the value is
 * already in words beside the bar (an upload's "42%").
 */
export function ProgressBar({
  value,
  max,
  label,
  tone = "neutral",
  className,
}: {
  value: number;
  max: number;
  /** What is counted: "Lots complete". Spoken with the numbers. Omit only when the value is in
      words beside the bar. */
  label?: string;
  /** Neutral by default; warning or danger when the time or allowance is running out. */
  tone?: ProgressTone;
  className?: string;
}) {
  const safeMax = Math.max(0, max);
  const safeValue = Math.min(Math.max(0, value), safeMax);
  const percent = safeMax > 0 ? Math.round((safeValue / safeMax) * 100) : 0;
  return (
    <LaxProgressBar
      percent={percent}
      {...(label !== undefined ? { label } : {})}
      valueNow={safeValue}
      valueMax={safeMax}
      valueText={`${safeValue} of ${safeMax}`}
      className={cn("bg-staff-sunken", className)}
      fillClassName={FILL_BY_TONE[tone]}
      tone={tone}
    />
  );
}
