"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as React from "react";
import { usePortalContainerScope } from "../lib/portal-container.js";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";
import { useLayerAttributes } from "./density.js";
import { openAutoFocusProps } from "./dialog-focus.js";
import { useReturnFocus } from "./return-focus.js";
import { Scrim } from "./scrim.js";

/** 480px for a record's quick view, 640px for a form with fields side by side. */
export type DrawerPanelSize = "md" | "lg";

/** Full width on a phone; from 640px a fixed width. */
const WIDTH: Record<DrawerPanelSize, string> = {
  md: "w-full sm:w-[480px]",
  lg: "w-full sm:w-[640px]",
};

type DataAttributes = { [K in `data-${string}`]?: string };

/** What a host may add to the panel's content: handlers, return focus and `data-*` hooks. */
export type DrawerPanelContentProps = Pick<
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
  "onInteractOutside" | "onKeyDown" | "onCloseAutoFocus"
> &
  DataAttributes;

export type DrawerPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The control that opens the panel; see `Drawer`. */
  trigger?: React.ReactElement;
  title: React.ReactNode;
  /** A line under the title: who, how much, when. Read as the panel's description. */
  description?: React.ReactNode;
  /** Status badge(s) beside the title. */
  status?: React.ReactNode;
  /** Header actions beside Close. */
  actions?: React.ReactNode;
  /** The scrolling body. */
  children: React.ReactNode;
  /** Pinned to the bottom, with the primary action last. */
  footer?: React.ReactNode;
  size?: DrawerPanelSize;
  /** The body's accessible name: it takes focus so a long panel scrolls by keyboard. */
  bodyLabel?: string;
  closeLabel?: string;
  /**
   * `false` leaves the page behind usable: no scrim and no focus trap, for a panel docked beside
   * its list. Escape and Close still close it. Defaults to `true`.
   */
  modal?: boolean;
  /** Facts or a queue position under the description, in the header. */
  detail?: React.ReactNode;
  /** Puts the header actions on their own row above the title, at every width. */
  actionsFirst?: boolean;
  /** Handlers and `data-*` hooks for the panel itself; they win over the kit's own. */
  contentProps?: DrawerPanelContentProps;
  /** `data-*` hooks for the header actions row. */
  actionsProps?: DataAttributes;
  /** `data-*` hooks for the footer. */
  footerProps?: DataAttributes;
};

/**
 * A side panel for a record beside its list: slides from the right at 480px (640px for `lg`),
 * full width on a phone. A hairline header holds the title, status and actions with Close at the
 * far end, the body scrolls between it and the footer, and focus starts on the title, as in a
 * dialog, so no ring appears on a header button until the person presses Tab. It is built on the
 * dialog primitive like `Drawer`, so it keeps the focus trap, Escape, scrim and return focus.
 */
export function DrawerPanel({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  status,
  actions,
  children,
  footer,
  size = "md",
  bodyLabel = "Panel content",
  closeLabel = "Close panel",
  modal = true,
  detail,
  actionsFirst = false,
  contentProps,
  actionsProps,
  footerProps,
}: DrawerPanelProps) {
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  const layer = useLayerAttributes();
  const scope = usePortalContainerScope<HTMLDivElement>();
  const returnFocus = useReturnFocus(open);
  const { onCloseAutoFocus: hostCloseAutoFocus, ...hostContentProps } = contentProps ?? {};
  // The host's handler runs first; the kit returns focus unless the host prevented the default.
  const onCloseAutoFocus = (event: Event) => {
    hostCloseAutoFocus?.(event);
    if (!event.defaultPrevented) returnFocus(event);
  };
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      {trigger ? <DialogPrimitive.Trigger asChild>{trigger}</DialogPrimitive.Trigger> : null}
      <DialogPrimitive.Portal>
        <Scrim />
        <DialogPrimitive.Content
          ref={scope.ref}
          {...layer}
          data-lax-motion="sheet"
          data-side="right"
          onCloseAutoFocus={onCloseAutoFocus}
          {...openAutoFocusProps(titleRef)}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-y-0 right-0 z-[var(--z-overlay,60)] flex h-full flex-col gap-0 overflow-hidden outline-none",
            "border-l border-lax-line bg-lax-surface p-0 text-lax-fg shadow-lax-lg",
            WIDTH[size],
          )}
          {...hostContentProps}
        >
          {scope.provide(
            <>
              <header className="flex shrink-0 flex-wrap items-start gap-x-3 gap-y-2 border-b border-lax-line px-5 py-4">
                <div className="order-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogPrimitive.Title
                      ref={titleRef}
                      tabIndex={-1}
                      className="font-lax text-lax-16 font-semibold text-lax-fg outline-none"
                    >
                      {title}
                    </DialogPrimitive.Title>
                    {status}
                  </div>
                  {description ? (
                    <DialogPrimitive.Description className="mt-1 text-lax-13 text-lax-muted">
                      {description}
                    </DialogPrimitive.Description>
                  ) : null}
                  {detail}
                </div>
                {/* On a phone the actions take their own row under the title, so the title keeps the
                width; from 640px they sit beside Close. `actionsFirst` keeps that row above the
                title at every width, for a panel too narrow to share the line. */}
                {actions ? (
                  <div
                    {...actionsProps}
                    className={cn(
                      "-ml-2 flex basis-full items-center gap-1",
                      actionsFirst
                        ? "order-first -mt-1"
                        : "order-3 sm:order-2 sm:-mt-1 sm:ml-0 sm:basis-auto",
                    )}
                  >
                    {actions}
                  </div>
                ) : null}
                <div className="order-2 -mt-1 -mr-2 flex shrink-0 items-center sm:order-3">
                  <DialogPrimitive.Close asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={closeLabel}>
                      <X aria-hidden />
                    </Button>
                  </DialogPrimitive.Close>
                </div>
              </header>
              <section
                // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must take focus to scroll by keyboard.
                tabIndex={0}
                aria-label={bodyLabel}
                data-lenis-prevent
                className={cn(
                  "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5",
                  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-lax-focus",
                )}
              >
                {children}
              </section>
              {footer ? (
                <footer
                  {...footerProps}
                  className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-lax-line bg-lax-surface px-5 pt-3 pb-[max(--spacing(3),env(safe-area-inset-bottom))]"
                >
                  {footer}
                </footer>
              ) : null}
            </>,
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
