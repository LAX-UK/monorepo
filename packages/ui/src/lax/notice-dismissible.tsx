"use client";

import { X } from "lucide-react";
import * as React from "react";
import { buttonVariants } from "./button-variants.js";
import { NoticeView, type NoticeViewProps } from "./notice-view.js";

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

/** A notice with a close button: the client half of `Notice`'s `dismissible`. */
export function DismissibleNotice({
  view,
  onDismiss,
  label = "Dismiss",
}: {
  view: NoticeViewProps;
  onDismiss?: () => void;
  label?: string;
}) {
  const [open, setOpen] = React.useState(true);
  const root = React.useRef<HTMLDivElement>(null);
  if (!open) return null;

  const dismiss = () => {
    const host = root.current;
    const next = host ? nextTabbableAfter(host) : null;
    setOpen(false);
    onDismiss?.();
    next?.focus({ preventScroll: true });
  };

  return (
    <NoticeView
      {...view}
      ref={root}
      dismiss={
        <button
          type="button"
          aria-label={label}
          onClick={dismiss}
          className={`${buttonVariants({ variant: "ghost", size: "icon-lg" })} -my-1.5 -mr-1.5`}
        >
          <X aria-hidden />
        </button>
      }
    />
  );
}
