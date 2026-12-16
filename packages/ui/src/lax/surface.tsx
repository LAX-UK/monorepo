import type * as React from "react";
import { cn } from "../lib/utils.js";

/*
 * Typography has no component on purpose: text is set with the `text-lax-*` scale and
 * `pageTitleClass` (from ./styles.js), so a heading or a paragraph is an element with classes,
 * not a wrapper that has to guess its tag.
 */

export type SurfaceProps<T extends React.ElementType = "div"> = {
  /** The element to render: `section`, `article`, `li`, `aside`. Defaults to `div`. */
  as?: T;
  /** Inner padding: none (default), `sm` 12px, `md` 16/20px, `lg` 20/24px. */
  padding?: "none" | "sm" | "md" | "lg";
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentPropsWithoutRef<T>, "as" | "padding" | "className" | "children">;

const paddings = {
  none: "",
  sm: "p-3",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
} as const;

/**
 * The LAX card: a hairline frame on the surface colour with the card radius and the medium
 * shadow. Content brings its own structure; the element is a plain box unless `as` names a
 * landmark or list item.
 */
export function Surface<T extends React.ElementType = "div">({
  as,
  padding = "none",
  className,
  ...props
}: SurfaceProps<T>) {
  const Component: React.ElementType = as ?? "div";
  return (
    <Component
      {...props}
      className={cn(
        "rounded-lax-card border border-lax-line bg-lax-surface text-lax-fg shadow-lax-md",
        paddings[padding],
        className,
      )}
    />
  );
}
