"use client";

import { countdownToneClass } from "@/lib/presenters/countdown-tone";
import type { SaleCloseSpec, SaleCloseView } from "@/lib/time/sale-close";
import {
  type SaleCloseLine as CloseLine,
  TIME_LEFT_DATE_BEYOND_MS,
  saleCloseLineWith,
} from "@auction/domain";
import { useClockTick } from "@auction/ui/clock";
import { cn } from "@auction/ui/lib/utils";
import { Clock, Gavel } from "lucide-react";
import { useMemo } from "react";

const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const WEEK_MS = TIME_LEFT_DATE_BEYOND_MS;
const DATE_RECHECK_MS = 6 * 60 * MINUTE_MS;

const ICONS = { clock: Clock, room: Gavel } as const;

/**
 * The line at `now` by the one rule. Run here without the date formatter, which the server already
 * applied: a date keeps the text the server drew.
 */
function lineAt(spec: SaleCloseSpec, now: number, dateText: string): CloseLine | null {
  const line = saleCloseLineWith(
    { ...spec, firstCloseAt: new Date(spec.firstCloseAt), now: new Date(now) },
    () => "",
  );
  return line?.kind === "date" ? { ...line, text: dateText } : line;
}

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
  // Wakes when the words can next change: each second in the final hour, otherwise each minute,
  // and never once the close has passed or the room is running.
  const nowMs = useClockTick(
    (now) => {
      const line = lineAt(spec, now, close.text);
      if (!line || line.kind === "inRoom" || line.kind === "closingNow") return null;
      // A date waits for the day it becomes a count, looking again at least every few hours.
      if (line.kind === "date") {
        return spec.external ? null : Math.min(endMs - now - WEEK_MS, DATE_RECHECK_MS);
      }
      const step = line.ticksEverySecond ? SECOND_MS : MINUTE_MS;
      return Math.min(step - (now % step), Math.max(endMs - now, 1));
    },
    { key: `${spec.firstCloseAt}|${spec.inRoomNow}|${spec.external}` },
  );
  const line = nowMs === null ? null : lineAt(spec, nowMs, close.text);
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
