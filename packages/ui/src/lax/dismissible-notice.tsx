"use client";

import { X } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { buttonVariants } from "./button-variants.js";
import { Notice } from "./notice.js";

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A control the person cannot reach: hidden, inert, aria-hidden or not displayed. */
function isUnreachable(element: HTMLElement): boolean {
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return true;
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return true;
  }
  return false;
}

/**
 * Where focus goes when `from` is removed: the next control after it in reading order, else the
 * one before it, else the parent (made focusable), so the keyboard keeps its place instead of
 * falling to the page body.
 */
function focusTargetAround(from: HTMLElement): HTMLElement | null {
  let previous: HTMLElement | null = null;
  for (const candidate of document.querySelectorAll<HTMLElement>(TABBABLE)) {
    if (from.contains(candidate) || isUnreachable(candidate)) continue;
    if (from.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) {
      return candidate;
    }
    previous = candidate;
  }
  if (previous) return previous;
  const parent = from.parentElement;
  if (parent && parent.tabIndex < 0 && !parent.hasAttribute("tabindex")) parent.tabIndex = -1;
  return parent;
}

export type DismissibleNoticeProps = React.ComponentProps<typeof Notice> & {
  /** Called once when the notice is dismissed, to remember the choice. */
  onDismiss?: () => void;
  /** The close button's accessible name. "Dismiss" by default. */
  dismissLabel?: string;
};

/**
 * A `Notice` the person can close: a notice they have read and do not need again (a tip, a
 * result), never one that blocks the work. The close is the kit's round 44px control at the end.
 * Dismissing hides the notice, calls `onDismiss` once and moves focus to the next control after it
 * (else the one before it, else the parent).
 *
 * It keeps its own "dismissed" state: give it a new `key` to show it again (for a new message).
 * `className` goes on the wrapper, so a width or grid class holds the close button inside the box.
 *
 * Import it from `@auction/ui/lax/dismissible-notice`. The `Notice` in `@auction/ui/lax/notice` and the
 * barrel has no close button and none of its code, for pages where every byte of start-up script
 * counts (lax bid home).
 */
export function DismissibleNotice({
  onDismiss,
  dismissLabel = "Dismiss",
  className,
  ...notice
}: DismissibleNoticeProps) {
  const [open, setOpen] = React.useState(true);
  const root = React.useRef<HTMLDivElement>(null);
  if (!open) return null;

  const dismiss = () => {
    const host = root.current;
    const target = host ? focusTargetAround(host) : null;
    setOpen(false);
    onDismiss?.();
    target?.focus();
  };

  return (
    <div ref={root} className={cn("relative", className)}>
      <Notice {...notice} className="min-h-12 w-full pe-14!" />
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={dismiss}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-lg" }),
          "absolute end-1.5 top-0.5 rounded-full sm:top-1/2 sm:-translate-y-1/2",
        )}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}
