"use client";

import { X } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { buttonVariants } from "./button-variants.js";
import { Notice as PlainNotice } from "./notice.js";

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The first control after `from` in reading order, so a dismissed notice leaves focus where the
 * person would tab to next instead of dropping it on the page body.
 */
function nextTabbableAfter(from: HTMLElement): HTMLElement | null {
  for (const candidate of document.querySelectorAll<HTMLElement>(TABBABLE)) {
    if (from.contains(candidate)) continue;
    if (from.compareDocumentPosition(candidate) & Node.DOCUMENT_POSITION_FOLLOWING) {
      return candidate;
    }
  }
  return null;
}

export type NoticeProps = React.ComponentProps<typeof PlainNotice> & {
  /**
   * Adds a 44px close button at the end of the notice. Dismissing hides the notice and moves focus
   * to the next control after it, so the keyboard keeps its place. Use it for a notice the person
   * has read and does not need again (a tip, a result), never for one that blocks the work.
   */
  dismissible?: boolean;
  /** Called once when the notice is dismissed, to remember the choice. */
  onDismiss?: () => void;
  /** The close button's accessible name. "Dismiss" by default. */
  dismissLabel?: string;
};

/**
 * The kit's notice with the option to dismiss it: everything `Notice` does, plus `dismissible`.
 * Import it from `@auction/ui/lax/notice-dismissible`. The `Notice` in `@auction/ui/lax/notice`
 * and the barrel is the same notice without the close button and without its code, for pages
 * where every byte of start-up script counts (lax bid home); use it unless the notice is dismissible.
 */
export function Notice({
  dismissible = false,
  onDismiss,
  dismissLabel = "Dismiss",
  className,
  ...rest
}: NoticeProps) {
  const [open, setOpen] = React.useState(true);
  const root = React.useRef<HTMLDivElement>(null);
  if (!dismissible) return <PlainNotice {...(className ? { className } : {})} {...rest} />;
  if (!open) return null;

  const dismiss = () => {
    const host = root.current;
    const next = host ? nextTabbableAfter(host) : null;
    setOpen(false);
    onDismiss?.();
    next?.focus({ preventScroll: true });
  };

  return (
    <div ref={root} className="relative">
      <PlainNotice className={cn("min-h-lax-control-lg pe-14!", className)} {...rest} />
      <button
        type="button"
        aria-label={dismissLabel}
        onClick={dismiss}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-lg" }),
          "absolute top-1 right-1.5 sm:top-1/2 sm:-translate-y-1/2",
        )}
      >
        <X aria-hidden />
      </button>
    </div>
  );
}
