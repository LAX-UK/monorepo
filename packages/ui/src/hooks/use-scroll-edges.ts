"use client";

import { type RefObject, useEffect, useState } from "react";

export type ScrollEdges = {
  /** Content is hidden before the start (scrolled away from the left edge). */
  start: boolean;
  /** Content is hidden past the end. */
  end: boolean;
};

const NONE: ScrollEdges = { start: false, end: false };

/**
 * Which ends of a horizontal scroller hide content, in whole pixels. `padStart` and `padEnd` are
 * the scroller's own inline padding (e.g. the room a row keeps for a focus ring): scrolling past
 * empty padding reveals nothing, so only content beyond it counts as hidden.
 */
export function readScrollEdges(el: {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  padStart?: number;
  padEnd?: number;
}): ScrollEdges {
  const padStart = el.padStart ?? 0;
  const padEnd = el.padEnd ?? 0;
  return {
    start: el.scrollLeft - padStart > 1,
    end: el.scrollWidth - padEnd - (el.scrollLeft + el.clientWidth) > 1,
  };
}

const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * Tracks whether a horizontal scroller has more content to either side, so it can draw a fade at
 * that edge. Updates on scroll and when the scroller or its content changes size.
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>): ScrollEdges {
  const [edges, setEdges] = useState<ScrollEdges>(NONE);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Padding only changes with layout, so read it on mount and on resize, not on every scroll.
    let padStart = 0;
    let padEnd = 0;
    const readPadding = () => {
      const style = getComputedStyle(el);
      padStart = px(style.paddingInlineStart);
      padEnd = px(style.paddingInlineEnd);
    };
    const update = () =>
      setEdges((prev) => {
        const next = readScrollEdges({
          scrollLeft: el.scrollLeft,
          clientWidth: el.clientWidth,
          scrollWidth: el.scrollWidth,
          padStart,
          padEnd,
        });
        return prev.start === next.start && prev.end === next.end ? prev : next;
      });
    const onResize = () => {
      readPadding();
      update();
    };
    onResize();
    el.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(onResize);
    observer?.observe(el);
    if (el.firstElementChild) observer?.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [ref]);

  return edges;
}
