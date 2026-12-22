"use client";

import * as React from "react";
import { cn } from "../lib/cn.js";

export type ScrollEdges = { top: boolean; bottom: boolean };

/** Which edges of a scroll container have more content past them. */
export function scrollEdges(el: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}): ScrollEdges {
  const slack = 1;
  return {
    top: el.scrollTop > slack,
    bottom: el.scrollTop + el.clientHeight < el.scrollHeight - slack,
  };
}

/**
 * The fade at each edge that has more pages past it, drawn as a mask on the scroll box itself.
 * The outer 0.75rem is fully transparent and the next 1.75rem ramps to opaque, so a row that
 * overhangs the edge by only a few pixels is not drawn at all (it can never show as a stray
 * line above the collapse button) and nothing is painted on top of the nav, so there is no
 * colour to match and no layer to order against the footer's border.
 */
const FADE_MASK: Record<"top" | "bottom" | "both", string> = {
  top: "[mask-image:linear-gradient(to_bottom,transparent_0.75rem,black_2.5rem)]",
  bottom:
    "[mask-image:linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent_calc(100%-0.75rem))]",
  both: "[mask-image:linear-gradient(to_bottom,transparent_0.75rem,black_2.5rem,black_calc(100%-2.5rem),transparent_calc(100%-0.75rem))]",
};

/** Which fade the edges call for, or undefined while the whole nav is in view. */
export function navFadeEdge({ top, bottom }: ScrollEdges): "top" | "bottom" | "both" | undefined {
  if (top && bottom) return "both";
  if (top) return "top";
  if (bottom) return "bottom";
  return undefined;
}

/** The mask for the edges that hide more, or undefined while the whole nav is in view. */
export function navFadeMask(edges: ScrollEdges): string | undefined {
  const edge = navFadeEdge(edges);
  return edge ? FADE_MASK[edge] : undefined;
}

/**
 * Scroll padding matching the fade (2.5rem each side), so a row brought into view by Tab stops
 * clear of the faded band instead of flush with the edge.
 */
export const NAV_SCROLL_PADDING = "scroll-py-10";

/**
 * The navigation's scroll container. When pages run past the viewport (short laptop screens, many
 * groups) the edge with more pages fades out, so a cut-off group reads as "scroll for more"
 * rather than as the end of the list.
 */
export function NavScrollArea({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState<ScrollEdges>({ top: false, bottom: false });

  const update = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const next = scrollEdges(el);
    setEdges((prev) => (prev.top === next.top && prev.bottom === next.bottom ? prev : next));
  }, []);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [update]);

  const edge = navFadeEdge(edges);
  const fade = edge ? FADE_MASK[edge] : undefined;
  return (
    <div className="min-h-0 flex-1">
      <div
        ref={ref}
        onScroll={update}
        {...(edge ? { "data-fade": edge } : {})}
        className={cn(
          "h-full overflow-y-auto overflow-x-hidden [scrollbar-width:thin]",
          NAV_SCROLL_PADDING,
          fade,
          className,
        )}
      >
        <div>{children}</div>
      </div>
    </div>
  );
}
