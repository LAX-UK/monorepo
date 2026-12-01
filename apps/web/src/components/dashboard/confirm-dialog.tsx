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
 * The client workspace's confirmation for destructive or high-impact actions, on the kit dialog:
 * Cancel, then the one confirm, which shows its progress and ignores repeat presses.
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
      description={body}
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
    />
  );
}
