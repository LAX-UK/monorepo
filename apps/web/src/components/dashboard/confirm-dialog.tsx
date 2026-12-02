"use client";

import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import type { ReactNode } from "react";

export type ConfirmDialogTone = "danger" | "warning" | "info";

export type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmDialogTone;
  loading?: boolean;
  /** Replaces the confirm label while loading ("Removing…"); "Working…" when not given. */
  loadingLabel?: string;
  onConfirm: () => void | Promise<void>;
};

const CONFIRM_VARIANT = {
  danger: "danger",
  warning: "primary",
  info: "secondary",
} as const satisfies Record<ConfirmDialogTone, "danger" | "primary" | "secondary">;

/**
 * Where focus goes on closing when the control that opened the dialog is gone (deleting a draft
 * removes the row menu that opened it): the page's main landmark, which is focusable on request.
 */
function focusMainLandmark(): HTMLElement | null {
  const main = document.getElementById("main-content") ?? document.querySelector("main");
  if (!(main instanceof HTMLElement)) return null;
  if (!main.hasAttribute("tabindex")) main.tabIndex = -1;
  return main;
}

/**
 * The client workspace's confirmation for destructive or high-impact actions, on the kit dialog
 * (the older shared confirm dialog has no focus fallback and no scrolling body): Cancel, then the
 * one confirm, which shows its progress and ignores repeat presses. A plain-text `body` is the
 * dialog's description; richer content goes in the scrolling body so a long one (the withdrawal
 * terms) never pushes the buttons out of reach on a phone sheet.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  loadingLabel = "Working…",
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      {...(typeof body === "string" ? { description: body } : {})}
      returnFocusFallback={focusMainLandmark}
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={CONFIRM_VARIANT[tone]}
            loading={loading}
            onClick={() => void onConfirm()}
          >
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {typeof body === "string" ? null : body}
    </Dialog>
  );
}
