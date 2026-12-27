"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ElementType, useLayoutEffect, useRef } from "react";
import { useScrollEdges } from "../../hooks/use-scroll-edges.js";
import { cn } from "../../lib/utils.js";
import { ScrollRow, type ScrollRowProps } from "./scroll-row.js";

/** How much of the row's visible width one press moves it, so the last item seen stays in view. */
const STEP = 0.8;

/** The distance and direction one arrow press scrolls the row. */
export function scrollRowStep(clientWidth: number, direction: "back" | "forward"): number {
  const distance = Math.round(clientWidth * STEP);
  return direction === "back" ? -distance : distance;
}

const ARROW =
  // Desktop pointers only: a touch screen scrolls by hand, so the arrows never show there.
  "absolute top-1/2 z-10 hidden size-8 -translate-y-1/2 items-center justify-center rounded-full border border-outline-variant bg-surface text-on-surface shadow-sm transition-colors hover:bg-surface-container [@media(hover:hover)_and_(pointer:fine)]:flex";

/**
 * A `ScrollRow` with previous and next buttons for a mouse: each shows only on the side that
 * hides more, and never on a touch screen. The row keeps its edge fade. Meant for chip rows; the
 * arrows are skipped by the keyboard, which already scrolls the row by moving focus along it.
 */
export function ScrollRowWithArrows<T extends ElementType = "div">({
  className,
  wrapperClassName,
  ...row
}: ScrollRowProps<T> & { wrapperClassName?: string }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    rowRef.current = wrapper.current?.querySelector<HTMLElement>("[data-scroll-row]") ?? null;
  }, []);
  const edges = useScrollEdges(rowRef);

  const scroll = (direction: "back" | "forward") => {
    const el = rowRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({
      left: scrollRowStep(el.clientWidth, direction),
      behavior: reduce ? "auto" : "smooth",
    });
  };

  return (
    <div ref={wrapper} className={cn("relative min-w-0 max-w-full", wrapperClassName)}>
      <ScrollRow {...(row as ScrollRowProps<T>)} {...(className ? { className } : {})} />
      {edges.start ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Scroll back"
          data-scroll-arrow="back"
          className={cn(ARROW, "left-0")}
          onClick={() => scroll("back")}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
      ) : null}
      {edges.end ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Scroll forward"
          data-scroll-arrow="forward"
          className={cn(ARROW, "right-0")}
          onClick={() => scroll("forward")}
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
