import type * as React from "react";
import { cn } from "../lib/utils.js";

/*
 * Typography has no component on purpose: text is set with the `text-lax-*` scale and
 * `pageTitleClass` (from ./styles.js), so a heading or a paragraph is an element with classes,
 * not a wrapper that has to guess its tag.
 */

export type SurfaceVariant = "card" | "section" | "inset" | "quiet";

export type SurfaceProps<T extends React.ElementType = "div"> = {
  /** The element to render: `section`, `article`, `li`, `aside`. Defaults to `div`. */
  as?: T;
  /**
   * `card` (default) the framed card with a shadow; `section` a lighter frame with its own
   * padding for a page section; `inset` the sunken frame of a grouped list; `quiet` a sunken
   * block with no frame.
   */
  variant?: SurfaceVariant;
  /** Inner padding: none (default), `sm` 12px, `md` 16/20px, `lg` 20/24px. */
  padding?: "none" | "sm" | "md" | "lg";
  /** The surface reacts to hover and shows a focus ring while something inside has focus. */
  interactive?: boolean;
  className?: string;
  children?: React.ReactNode;
} & Omit<
  React.ComponentPropsWithoutRef<T>,
  "as" | "variant" | "padding" | "interactive" | "className" | "children"
>;

/*
 * Each value is the one the established Surface drew inside the workspace shell, where Bid's
 * surface names resolve to the LAX layer: `surface-container-lowest` is `--lax-surface`,
 * `surface-container-low` is `--lax-sunken`, `border-hairline` is `--lax-line`. The radius
 * classes stay `rounded-2xl`, `-xl` and `-lg` (all the 12px card radius under lax-radius.css)
 * and the card shadow stays Tailwind's `shadow-md`: `--lax-shadow-md` is a different, floating
 * shadow and would change the look.
 */
const variants = {
  card: "rounded-2xl border border-lax-line bg-lax-surface shadow-md",
  section: "rounded-xl border border-lax-line bg-lax-surface/40 p-4 sm:p-6",
  inset: "overflow-hidden rounded-xl border border-lax-line bg-lax-sunken",
  quiet: "rounded-lg bg-lax-sunken",
} as const;

const paddings = {
  none: "",
  sm: "p-3",
  md: "p-4 sm:p-5",
  lg: "p-5 sm:p-6",
} as const;

const interactiveClass =
  "transition-colors hover:bg-lax-neutral-bg/50 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2";

/**
 * The LAX card and its siblings: a hairline frame on the surface colour. Content brings its own
 * structure; the element is a plain box unless `as` names a landmark or list item.
 */
export function Surface<T extends React.ElementType = "div">({
  as,
  variant = "card",
  padding = "none",
  interactive = false,
  className,
  ...props
}: SurfaceProps<T>) {
  const Component: React.ElementType = as ?? "div";
  return (
    <Component
      {...props}
      className={cn(
        "text-lax-fg",
        variants[variant],
        paddings[padding],
        interactive && interactiveClass,
        className,
      )}
    />
  );
}
