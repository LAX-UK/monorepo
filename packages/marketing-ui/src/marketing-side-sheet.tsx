"use client";

import { cn } from "@auction/ui";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetDescription,
  BottomSheetHeader,
  BottomSheetTitle,
} from "@auction/ui/components/bottom-sheet";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@auction/ui/components/sheet";
import { type ReactNode, type RefObject, useCallback } from "react";
import { useSplitOverlayOpenLg } from "./hooks/use-split-overlay-open.js";

export type MarketingSideSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sentence case: "Send an enquiry", not "SEND AN ENQUIRY" or "Send An Enquiry". */
  title: string;
  description?: string;
  children: ReactNode;
  /** Sticky actions below the scroll body. */
  footer?: ReactNode;
  /** Element that opened the sheet; focus returns here on close. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
};

/** One title style for every side sheet (CSW-71): a 24/32 sentence-case heading. */
const TITLE_CLASS = "text-2xl font-medium leading-8 text-on-surface";

/** Bottom sheet below `lg`, 576px right side sheet at `lg+` — task panels (enquiry, forms). */
export function MarketingSideSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  returnFocusRef,
  className,
}: MarketingSideSheetProps) {
  const handleOpenChange = useCallback(
    (next: boolean) => {
      if (!next && returnFocusRef) {
        requestAnimationFrame(() => returnFocusRef.current?.focus());
      }
      onOpenChange(next);
    },
    [onOpenChange, returnFocusRef],
  );
  const { mobile, desktop } = useSplitOverlayOpenLg(open, handleOpenChange);

  return (
    <>
      <BottomSheet {...mobile}>
        <BottomSheetContent
          overlayClassName="lg:hidden"
          {...(footer ? { footer } : {})}
          className={cn(
            "max-h-[min(92dvh,720px)] border-border-hairline bg-surface-container-lowest lg:hidden",
            className,
          )}
        >
          <BottomSheetHeader className="shrink-0 border-b border-border-hairline px-6 py-4 text-left">
            <BottomSheetTitle className={TITLE_CLASS}>{title}</BottomSheetTitle>
            <BottomSheetDescription
              className={cn("text-sm text-on-surface-variant", !description && "sr-only")}
            >
              {description ?? title}
            </BottomSheetDescription>
          </BottomSheetHeader>
          <div className="px-6 py-4">{children}</div>
        </BottomSheetContent>
      </BottomSheet>

      <Sheet {...desktop}>
        <SheetContent
          side="right"
          overlayClassName="hidden lg:block"
          data-testid="marketing-side-sheet"
          className={cn(
            "hidden w-full flex-col gap-0 border-border-hairline bg-surface-container-lowest p-0 sm:max-w-none lg:flex lg:w-[36rem] lg:max-w-[36rem]",
            className,
          )}
        >
          <SheetHeader className="shrink-0 border-b border-border-hairline px-6 py-5 pr-14 text-left">
            <SheetTitle className={TITLE_CLASS}>{title}</SheetTitle>
            <SheetDescription
              className={cn("text-sm text-on-surface-variant", !description && "sr-only")}
            >
              {description ?? title}
            </SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5" data-lenis-prevent>
            {children}
          </div>
          {footer ? <div className="shrink-0 border-t border-border-hairline">{footer}</div> : null}
        </SheetContent>
      </Sheet>
    </>
  );
}
