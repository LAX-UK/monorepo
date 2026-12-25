"use client";

import { cn } from "@auction/ui/lib/utils";
import type { ReactNode } from "react";

type Props = {
  visible: boolean;
  children: ReactNode;
  className?: string;
};

/**
 * Shows and hides countdown slots on the Live pill. The slot's width switches at once, so the
 * space is never animated and no frame lays the pill out in between (MC8: it "reserves or
 * collapses its space at once"). Hiding collapses at once (`max-w-0` with `overflow-hidden`), so
 * only the reveal fades: the content's opacity, on the enter token (hover-sweep.css).
 */
export function CountdownFadeSlot({ visible, children, className }: Props) {
  return (
    <span
      className={cn(
        "inline-block overflow-hidden transition-opacity",
        visible ? "max-w-[12rem] opacity-100" : "max-w-0 opacity-0",
        className,
      )}
      aria-hidden={!visible}
    >
      {children}
    </span>
  );
}
