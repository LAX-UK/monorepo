"use client";

import { Dialog } from "@auction/ui/lax/dialog";
import type { ReactNode, RefObject } from "react";

/**
 * Shared dialog chrome for the step-up prompts (title, description, footer actions). Copy and
 * actions live in leaf components — this module is layout only. Radix (inside the kit dialog)
 * supplies the focus trap, Escape to close and the dialog and description wiring.
 */
export function StepUpDialogShell({
  open,
  onOpenChange,
  title,
  description,
  footer,
  initialFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  footer?: ReactNode;
  /** Where focus lands on opening. */
  initialFocusRef?: RefObject<HTMLElement | null>;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={footer}
      footerLayout="stacked"
      {...(initialFocusRef ? { initialFocusRef } : {})}
    />
  );
}
