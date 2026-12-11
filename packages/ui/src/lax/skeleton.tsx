import type * as React from "react";
import { cn } from "../lib/utils.js";

export type SkeletonProps = Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> & {
  /**
   * `bar` (default) is a line of text or a control, with the small badge radius. `block` is a
   * panel, a card or a picture, with the card radius. A class passed in still wins.
   */
  shape?: "bar" | "block";
};

/** A placeholder at the final size of what is loading; hidden from assistive technology. */
export function Skeleton({ shape = "bar", className, ...rest }: SkeletonProps) {
  return (
    <span
      {...rest}
      aria-hidden
      className={cn("lax-skeleton lax-bar", shape === "block" && "rounded-lax-card", className)}
    />
  );
}
