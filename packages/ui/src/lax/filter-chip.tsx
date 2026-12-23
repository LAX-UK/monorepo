"use client";

import { ChevronDown, X } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { type ChipLayout, type ChipState, filterChipClass } from "./filter-chip-class.js";

/**
 * The one filter chip for the public pages: a full pill, 36px under a mouse and 44px under a
 * finger, 14px label. Rest draws a strong hairline on the surface; hover paints the hover overlay;
 * selected draws an ink edge, the selected overlay and a semibold label; unavailable draws a dashed
 * edge and quiet text (never a fade), and cannot be pressed.
 *
 * Four forms share this look, so a filter reads the same wherever it sits:
 * - `FilterChip` is a button: it toggles (`selected`, announced with `aria-pressed`), opens a
 *   menu (`menu`) or removes an applied filter (`onRemove`).
 * - `FilterChipLink` is a link for a choice that navigates (`selected` is `aria-current="page"`).
 * - `RemovableFilterChip` is an applied filter with a trailing X, as a button or a link.
 * - `layout="row"` draws the chip as a full-width list row, for filter sheets.
 */

const LABEL_CLASS = "min-w-0 truncate";

export type FilterChipProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type"> &
  ChipState & {
    layout?: ChipLayout;
    /** Opens a menu: draws the trailing chevron. The menu trigger supplies `aria-haspopup`. */
    menu?: boolean;
    /** The change is being applied: the chip stays in place, announces it and ignores presses. */
    pending?: boolean;
  };

/** A button chip: a toggle, or the trigger of a menu. */
export const FilterChip = React.forwardRef<HTMLButtonElement, FilterChipProps>(function FilterChip(
  {
    selected = false,
    unavailable = false,
    layout = "pill",
    menu = false,
    pending = false,
    className,
    children,
    onClick,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      // A menu trigger opens something, so it reports expanded/collapsed, not pressed.
      aria-pressed={menu ? undefined : selected}
      aria-busy={pending || undefined}
      disabled={unavailable}
      onClick={pending ? undefined : onClick}
      className={cn(
        filterChipClass({ selected, unavailable, layout }),
        pending && "cursor-progress",
        className,
      )}
      {...rest}
    >
      <span className={LABEL_CLASS}>{children}</span>
      {menu ? <ChevronDown aria-hidden /> : null}
    </button>
  );
});

export type FilterChipLinkProps = Omit<
  React.AnchorHTMLAttributes<HTMLAnchorElement>,
  "href" | "aria-current"
> &
  ChipState & {
    href: string;
    layout?: ChipLayout;
    /** The app's link component (e.g. `next/link`) for client-side navigation. */
    Link?: React.ElementType;
    scroll?: boolean;
    prefetch?: boolean;
  };

/**
 * A chip that navigates. The selected one is `aria-current="page"` (and never `aria-pressed`);
 * an unavailable one is a plain, non-interactive element, not a link to nowhere.
 */
export function FilterChipLink({
  href,
  selected = false,
  unavailable = false,
  layout = "pill",
  Link = "a",
  className,
  children,
  ...anchor
}: FilterChipLinkProps) {
  const classes = cn(filterChipClass({ selected, unavailable, layout }), className);
  if (unavailable) {
    return (
      <span aria-disabled="true" className={classes}>
        <span className={LABEL_CLASS}>{children}</span>
      </span>
    );
  }
  return (
    <Link href={href} aria-current={selected ? "page" : undefined} className={classes} {...anchor}>
      <span className={LABEL_CLASS}>{children}</span>
    </Link>
  );
}

type RemovableBase = {
  /** The applied filter, e.g. "Paintings". The control is named "Remove Paintings". */
  label: string;
  className?: string;
};

export type RemovableFilterChipProps = RemovableBase &
  (
    | { onRemove: () => void; href?: never; Link?: never; scroll?: never; pending?: boolean }
    | {
        href: string;
        Link?: React.ElementType;
        scroll?: boolean;
        onRemove?: never;
        pending?: never;
      }
  );

/** An applied filter: the label and a trailing X, one target that removes it. */
export function RemovableFilterChip(props: RemovableFilterChipProps) {
  const { label, className } = props;
  const accessibleName = `Remove ${label}`;
  const content = (
    <>
      <span className={LABEL_CLASS}>{label}</span>
      <X aria-hidden />
    </>
  );
  if (props.href !== undefined) {
    const { href, Link = "a", scroll } = props;
    return (
      <Link
        href={href}
        aria-label={accessibleName}
        className={cn(filterChipClass({}), className)}
        {...(scroll === undefined ? {} : { scroll })}
      >
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-label={accessibleName}
      aria-busy={props.pending || undefined}
      onClick={props.pending ? undefined : props.onRemove}
      className={cn(filterChipClass({}), props.pending && "cursor-progress", className)}
    >
      {content}
    </button>
  );
}
