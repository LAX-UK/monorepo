"use client";

import type { PositionIndicatorProps } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";

const MAX_VISIBLE = 3;
const TAP_MIN = "min-h-11 min-w-11";

type Props = PositionIndicatorProps;

/** Windowed dot pile: at most 3 small dots + "+N" for the rest. */
export function ThumbPile3PlusN({ total, index, onSelect, onOverflow, className }: Props) {
  if (total <= 1) return null;

  if (total <= MAX_VISIBLE) {
    return (
      <div
        className={cn("pointer-events-auto flex gap-1", className)}
        role="group"
        aria-label="Image position"
      >
        {Array.from({ length: total }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: stable dot index for position controls
          <ThumbDot key={i} i={i} total={total} active={i === index} onSelect={onSelect} />
        ))}
      </div>
    );
  }

  const windowIndices = windowedIndices(index, total, MAX_VISIBLE);
  const overflowCount = total - MAX_VISIBLE;

  return (
    <div
      className={cn("pointer-events-auto flex items-center gap-1", className)}
      role="group"
      aria-label="Image position"
    >
      {windowIndices.map((i) => (
        <ThumbDot key={i} i={i} total={total} active={i === index} onSelect={onSelect} />
      ))}
      <Button
        type="button"
        variant="ghost"
        size="md"
        className={cn(
          TAP_MIN,
          "rounded-full bg-lax-media-chip px-3 in-data-[lax-density=client]:px-3 font-label text-xs font-bold text-lax-on-media hover:bg-lax-media-chip hover:text-lax-on-media",
        )}
        aria-label={`View all ${total} images`}
        onClick={() => onOverflow?.()}
      >
        +{overflowCount}
      </Button>
    </div>
  );
}

function windowedIndices(current: number, total: number, max: number): number[] {
  if (total <= max) {
    return Array.from({ length: total }, (_, i) => i);
  }
  let start = Math.max(0, current - 1);
  if (start + max > total) start = total - max;
  return Array.from({ length: max }, (_, j) => start + j);
}

function ThumbDot({
  i,
  total,
  active,
  onSelect,
}: {
  i: number;
  total: number;
  active: boolean;
  onSelect: (i: number) => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-md"
      aria-label={`Show image ${i + 1} of ${total}`}
      aria-current={active ? "true" : undefined}
      onClick={() => onSelect(i)}
      className={cn(
        TAP_MIN,
        "rounded-full p-0 in-data-[lax-density=client]:px-0 hover:bg-transparent",
        active ? "bg-primary hover:bg-primary" : "bg-lax-on-media/50 hover:bg-lax-on-media/80",
      )}
    >
      <span
        className={cn(
          "block h-2.5 w-2.5 rounded-full",
          active ? "bg-lax-on-media" : "bg-on-surface",
        )}
        aria-hidden
      />
    </Button>
  );
}
