"use client";

import { countdownToneClass } from "@/lib/presenters/countdown-tone";
import { type SaleCloseView, lineForSpec } from "@/lib/time/sale-close";
import { useCountdownTick } from "@/lib/time/use-clock";
import { cn } from "@auction/ui/lib/utils";
import { Clock, Gavel } from "lucide-react";
import { useMemo } from "react";

const ICONS = { clock: Clock, room: Gavel } as const;

/**
 * A sale's close line, kept current with the shared clock: days and hours, then minutes and
 * seconds in the final hour, where it takes the urgent tone of a lot card. It starts from the
 * text the server drew, so hydration matches, and tells the same state the server would. The
 * icon is the clock, or the room while the sale runs there. The words carry the meaning; the
 * tone only adds to them.
 */
export function SaleCloseLine({
  close,
  className,
  showIcon = true,
}: {
  close: SaleCloseView;
  className?: string;
  showIcon?: boolean;
}) {
  const { spec } = close;
  const endMs = useMemo(() => Date.parse(spec.firstCloseAt), [spec.firstCloseAt]);
  const nowMs = useCountdownTick([endMs], { surface: "card" });
  const line = nowMs === null ? null : lineForSpec(spec, new Date(nowMs));
  const text = nowMs === null ? close.text : (line?.text ?? close.text);
  const icon = nowMs === null ? close.icon : (line?.icon ?? close.icon);
  const urgent = line?.urgent === true;
  const Icon = ICONS[icon];

  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 tabular-nums",
        urgent && line ? cn("font-medium", countdownToneClass(line.tone)) : null,
        className,
      )}
      data-urgent={urgent ? "true" : undefined}
    >
      {showIcon ? (
        <Icon aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
      ) : null}
      <span className="truncate" suppressHydrationWarning>
        {text}
      </span>
    </span>
  );
}
